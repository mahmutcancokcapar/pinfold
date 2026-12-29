use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use windows::core::PCWSTR;
use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, GetDC, ReleaseDC,
    SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, SRCCOPY,
};
use windows::Win32::Media::MediaFoundation::{
    IMFAttributes, IMFMediaBuffer, IMFMediaType, IMFSample, IMFSinkWriter, MFCreateAttributes,
    MFCreateMediaType, MFCreateMemoryBuffer, MFCreateSample, MFCreateSinkWriterFromURL,
    MFShutdown, MFStartup, MFAudioFormat_AAC, MFAudioFormat_PCM, MFMediaType_Audio,
    MFMediaType_Video, MFVideoFormat_H264, MFVideoFormat_RGB32, MFVideoInterlace_Progressive,
    MFSTARTUP_NOSOCKET, MF_MT_ALL_SAMPLES_INDEPENDENT, MF_MT_AUDIO_AVG_BYTES_PER_SECOND,
    MF_MT_AUDIO_BITS_PER_SAMPLE, MF_MT_AUDIO_BLOCK_ALIGNMENT, MF_MT_AUDIO_NUM_CHANNELS,
    MF_MT_AUDIO_SAMPLES_PER_SECOND, MF_MT_AVG_BITRATE, MF_MT_DEFAULT_STRIDE,
    MF_MT_FIXED_SIZE_SAMPLES, MF_MT_FRAME_RATE, MF_MT_FRAME_SIZE, MF_MT_INTERLACE_MODE,
    MF_MT_MAJOR_TYPE, MF_MT_PIXEL_ASPECT_RATIO, MF_MT_SAMPLE_SIZE, MF_MT_SUBTYPE,
    MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, MF_SINK_WRITER_DISABLE_THROTTLING, MF_VERSION,
};
use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_MULTITHREADED};
use windows::Win32::UI::WindowsAndMessaging::{
    DrawIconEx, GetCursorInfo, CURSORINFO, CURSOR_SHOWING, DI_NORMAL,
};

use crate::domain::error::{AppResult, PinfoldError};
use crate::recorder::audio::{
    AudioCaptureHub, AUDIO_CHUNK_FRAMES, TARGET_CHANNELS, TARGET_SAMPLE_RATE,
};
use crate::recorder::RecordingConfig;

fn pack_u64(hi: u32, lo: u32) -> u64 {
    ((hi as u64) << 32) | (lo as u64)
}

fn to_wide(path: &Path) -> Vec<u16> {
    OsStr::new(path)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

pub fn record_mp4(
    config: RecordingConfig,
    output_path: &Path,
    stop_flag: Arc<AtomicBool>,
    paused_flag: Arc<AtomicBool>,
    mic_muted_flag: Arc<AtomicBool>,
) -> AppResult<(u32, u32)> {
    let width = (config.width.max(192)) & !1;
    let height = (config.height.max(144)) & !1;
    let fps = if config.fps >= 50 { 60 } else { 30 };

    let audio_hub = AudioCaptureHub::start(
        config.record_mic,
        config.record_system_audio,
        stop_flag.clone(),
        paused_flag.clone(),
        mic_muted_flag,
    );

    let result = unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let mf_res = MFStartup(MF_VERSION, MFSTARTUP_NOSOCKET);
        if let Err(err) = mf_res {
            CoUninitialize();
            audio_hub.stop();
            return Err(PinfoldError::Window(format!(
                "Media Foundation başlatılamadı: {}",
                err
            )));
        }

        let res = run_encode_loop(
            &config,
            width,
            height,
            fps,
            output_path,
            &audio_hub,
            &stop_flag,
            &paused_flag,
        );

        let _ = MFShutdown();
        CoUninitialize();
        res
    };

    audio_hub.stop();
    result.map(|_| (width, height))
}

#[allow(clippy::too_many_arguments)]
unsafe fn run_encode_loop(
    config: &RecordingConfig,
    width: u32,
    height: u32,
    fps: u32,
    output_path: &Path,
    audio_hub: &AudioCaptureHub,
    stop_flag: &AtomicBool,
    paused_flag: &AtomicBool,
) -> AppResult<()> {
    let mut attrs: Option<IMFAttributes> = None;
    MFCreateAttributes(&mut attrs, 2)
        .map_err(|e| PinfoldError::Window(format!("MFCreateAttributes hatası: {}", e)))?;
    let attrs = attrs.ok_or_else(|| PinfoldError::Window("MF attributes alınamadı.".to_string()))?;
    let _ = attrs.SetUINT32(&MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS, 1);
    let _ = attrs.SetUINT32(&MF_SINK_WRITER_DISABLE_THROTTLING, 1);

    let wide = to_wide(output_path);
    let writer: IMFSinkWriter = MFCreateSinkWriterFromURL(PCWSTR(wide.as_ptr()), None, &attrs)
        .map_err(|e| PinfoldError::Window(format!("MP4 yazıcı oluşturulamadı: {}", e)))?;

    let video_out: IMFMediaType = MFCreateMediaType()
        .map_err(|e| PinfoldError::Window(format!("Video çıkış tipi hatası: {}", e)))?;
    video_out.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video)?;
    video_out.SetGUID(&MF_MT_SUBTYPE, &MFVideoFormat_H264)?;
    let bitrate = if width * height > 1920 * 1080 {
        14_000_000
    } else if fps >= 60 {
        12_000_000
    } else {
        8_000_000
    };
    video_out.SetUINT32(&MF_MT_AVG_BITRATE, bitrate)?;
    video_out.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)?;
    video_out.SetUINT64(&MF_MT_FRAME_SIZE, pack_u64(width, height))?;
    video_out.SetUINT64(&MF_MT_FRAME_RATE, pack_u64(fps, 1))?;
    video_out.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, pack_u64(1, 1))?;
    let video_stream_idx = writer
        .AddStream(&video_out)
        .map_err(|e| PinfoldError::Window(format!("Video akışı eklenemedi: {}", e)))?;

    let video_in: IMFMediaType = MFCreateMediaType()?;
    video_in.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Video)?;
    video_in.SetGUID(&MF_MT_SUBTYPE, &MFVideoFormat_RGB32)?;
    video_in.SetUINT32(&MF_MT_INTERLACE_MODE, MFVideoInterlace_Progressive.0 as u32)?;
    video_in.SetUINT64(&MF_MT_FRAME_SIZE, pack_u64(width, height))?;
    video_in.SetUINT64(&MF_MT_FRAME_RATE, pack_u64(fps, 1))?;
    video_in.SetUINT64(&MF_MT_PIXEL_ASPECT_RATIO, pack_u64(1, 1))?;
    video_in.SetUINT32(&MF_MT_DEFAULT_STRIDE, width * 4)?;
    video_in.SetUINT32(&MF_MT_FIXED_SIZE_SAMPLES, 1)?;
    video_in.SetUINT32(&MF_MT_ALL_SAMPLES_INDEPENDENT, 1)?;
    video_in.SetUINT32(&MF_MT_SAMPLE_SIZE, width * height * 4)?;
    writer
        .SetInputMediaType(video_stream_idx, &video_in, None)
        .map_err(|e| PinfoldError::Window(format!("Video giriş tipi ayarlanamadı: {}", e)))?;

    let audio_stream_idx = if audio_hub.is_enabled() {
        let audio_out: IMFMediaType = MFCreateMediaType()?;
        audio_out.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio)?;
        audio_out.SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_AAC)?;
        audio_out.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16)?;
        audio_out.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, TARGET_SAMPLE_RATE)?;
        audio_out.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, TARGET_CHANNELS)?;
        audio_out.SetUINT32(&MF_MT_AUDIO_AVG_BYTES_PER_SECOND, 16_000)?;
        let idx = writer
            .AddStream(&audio_out)
            .map_err(|e| PinfoldError::Window(format!("Ses akışı eklenemedi: {}", e)))?;

        let audio_in: IMFMediaType = MFCreateMediaType()?;
        audio_in.SetGUID(&MF_MT_MAJOR_TYPE, &MFMediaType_Audio)?;
        audio_in.SetGUID(&MF_MT_SUBTYPE, &MFAudioFormat_PCM)?;
        audio_in.SetUINT32(&MF_MT_AUDIO_BITS_PER_SAMPLE, 16)?;
        audio_in.SetUINT32(&MF_MT_AUDIO_SAMPLES_PER_SECOND, TARGET_SAMPLE_RATE)?;
        audio_in.SetUINT32(&MF_MT_AUDIO_NUM_CHANNELS, TARGET_CHANNELS)?;
        audio_in.SetUINT32(&MF_MT_AUDIO_BLOCK_ALIGNMENT, TARGET_CHANNELS * 2)?;
        audio_in.SetUINT32(
            &MF_MT_AUDIO_AVG_BYTES_PER_SECOND,
            TARGET_SAMPLE_RATE * TARGET_CHANNELS * 2,
        )?;
        audio_in.SetUINT32(&MF_MT_ALL_SAMPLES_INDEPENDENT, 1)?;
        writer
            .SetInputMediaType(idx, &audio_in, None)
            .map_err(|e| PinfoldError::Window(format!("Ses giriş tipi ayarlanamadı: {}", e)))?;
        Some(idx)
    } else {
        None
    };

    writer
        .BeginWriting()
        .map_err(|e| PinfoldError::Window(format!("MP4 yazımı başlatılamadı: {}", e)))?;

    let screen_dc = GetDC(Some(HWND::default()));
    let mem_dc = CreateCompatibleDC(Some(screen_dc));
    let mut bmi = BITMAPINFO::default();
    bmi.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
    bmi.bmiHeader.biWidth = width as i32;
    bmi.bmiHeader.biHeight = -(height as i32);
    bmi.bmiHeader.biPlanes = 1;
    bmi.bmiHeader.biBitCount = 32;
    bmi.bmiHeader.biCompression = BI_RGB.0;

    let mut bits_ptr = std::ptr::null_mut();
    let dib = CreateDIBSection(Some(mem_dc), &bmi, DIB_RGB_COLORS, &mut bits_ptr, None, 0)
        .map_err(|e| PinfoldError::Window(format!("DIB oluşturulamadı: {}", e)))?;
    let old_obj = SelectObject(mem_dc, dib.into());

    let frame_bytes = (width as usize) * (height as usize) * 4;
    let frame_duration_100ns = 10_000_000i64 / (fps as i64);
    let frame_interval = Duration::from_nanos(1_000_000_000u64 / (fps as u64));
    let audio_chunk_duration_100ns =
        ((AUDIO_CHUNK_FRAMES as i64) * 10_000_000i64) / (TARGET_SAMPLE_RATE as i64);

    let start_instant = Instant::now();
    let mut paused_accum = Duration::ZERO;
    let mut pause_started: Option<Instant> = None;
    let mut next_audio_pts_100ns = 0i64;
    let mut last_video_pts_100ns = -1i64;
    let mut frames_written = 0u64;

    while !stop_flag.load(Ordering::Relaxed) || frames_written < 2 {
        if paused_flag.load(Ordering::Relaxed) {
            if pause_started.is_none() {
                pause_started = Some(Instant::now());
            }
            std::thread::sleep(Duration::from_millis(20));
            continue;
        }
        if let Some(since) = pause_started.take() {
            paused_accum += since.elapsed();
        }

        let loop_start = Instant::now();
        let active_elapsed = start_instant.elapsed().saturating_sub(paused_accum);
        let pts_100ns = ((active_elapsed.as_nanos() / 100) as i64).max(last_video_pts_100ns + 1);
        last_video_pts_100ns = pts_100ns;

        let _ = BitBlt(
            mem_dc,
            0,
            0,
            width as i32,
            height as i32,
            Some(screen_dc),
            config.x,
            config.y,
            SRCCOPY,
        );

        if config.show_cursor {
            let mut ci = CURSORINFO {
                cbSize: std::mem::size_of::<CURSORINFO>() as u32,
                ..Default::default()
            };
            if GetCursorInfo(&mut ci).is_ok() && (ci.flags.0 & CURSOR_SHOWING.0) != 0 {
                let cx = ci.ptScreenPos.x - config.x;
                let cy = ci.ptScreenPos.y - config.y;
                if cx >= -32 && cy >= -32 && cx <= (width as i32) + 32 && cy <= (height as i32) + 32
                {
                    let _ = DrawIconEx(mem_dc, cx, cy, ci.hCursor.into(), 0, 0, 0, None, DI_NORMAL);
                }
            }
        }

        if !bits_ptr.is_null() {
            let pixels = std::slice::from_raw_parts(bits_ptr as *const u8, frame_bytes);
            if let Ok(sample) = build_mf_sample(pixels, pts_100ns, frame_duration_100ns) {
                writer
                    .WriteSample(video_stream_idx, &sample)
                    .map_err(|e| PinfoldError::Window(format!("Video karesi yazılamadı: {}", e)))?;
                frames_written += 1;
            }
        }

        if let Some(a_idx) = audio_stream_idx {
            while next_audio_pts_100ns <= pts_100ns {
                let pcm = audio_hub.drain_chunk_pcm();
                if let Ok(sample) =
                    build_mf_sample(&pcm, next_audio_pts_100ns, audio_chunk_duration_100ns)
                {
                    let _ = writer.WriteSample(a_idx, &sample);
                }
                next_audio_pts_100ns += audio_chunk_duration_100ns;
            }
        }

        let spent = loop_start.elapsed();
        if spent < frame_interval {
            std::thread::sleep(frame_interval - spent);
        }
    }

    SelectObject(mem_dc, old_obj);
    let _ = DeleteObject(dib.into());
    let _ = DeleteDC(mem_dc);
    let _ = ReleaseDC(Some(HWND::default()), screen_dc);

    writer
        .Finalize()
        .map_err(|e| PinfoldError::Window(format!("MP4 dosyası sonlandırılamadı: {}", e)))?;

    Ok(())
}

unsafe fn build_mf_sample(
    bytes: &[u8],
    pts_100ns: i64,
    duration_100ns: i64,
) -> windows::core::Result<IMFSample> {
    let buffer: IMFMediaBuffer = MFCreateMemoryBuffer(bytes.len() as u32)?;
    let mut dst_ptr = std::ptr::null_mut();
    buffer.Lock(&mut dst_ptr, None, None)?;
    std::ptr::copy_nonoverlapping(bytes.as_ptr(), dst_ptr, bytes.len());
    buffer.Unlock()?;
    buffer.SetCurrentLength(bytes.len() as u32)?;

    let sample: IMFSample = MFCreateSample()?;
    sample.AddBuffer(&buffer)?;
    sample.SetSampleTime(pts_100ns)?;
    sample.SetSampleDuration(duration_100ns)?;
    Ok(sample)
}

impl From<windows::core::Error> for PinfoldError {
    fn from(value: windows::core::Error) -> Self {
        PinfoldError::Window(value.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    #[test]
    fn encodes_valid_mp4_with_media_foundation() {
        let dir = tempdir().expect("tempdir");
        let out_path = dir.path().join("smoke.mp4");
        let stop = Arc::new(AtomicBool::new(false));
        let paused = Arc::new(AtomicBool::new(false));
        let muted = Arc::new(AtomicBool::new(false));

        let stop_trigger = stop.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(450));
            stop_trigger.store(true, Ordering::SeqCst);
        });

        let cfg = RecordingConfig {
            x: 0,
            y: 0,
            width: 320,
            height: 240,
            fps: 30,
            show_cursor: true,
            show_clicks: false,
            record_mic: false,
            record_system_audio: false,
            initial_annotations_json: None,
        };

        let (w, h) = record_mp4(cfg, &out_path, stop, paused, muted).expect("record_mp4");
        assert_eq!((w, h), (320, 240));
        let bytes = fs::read(&out_path).expect("read mp4");
        assert!(bytes.len() > 512, "mp4 too small: {}", bytes.len());
        assert_eq!(&bytes[4..8], b"ftyp", "missing MP4 ftyp header");
    }
}
