use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;

pub const TARGET_SAMPLE_RATE: u32 = 48_000;
pub const TARGET_CHANNELS: u32 = 2;
pub const AUDIO_CHUNK_FRAMES: usize = 960;

pub fn resample_to_stereo_48k(
    input: &[f32],
    src_rate: u32,
    src_channels: usize,
) -> Vec<f32> {
    if input.is_empty() || src_channels == 0 || src_rate == 0 {
        return Vec::new();
    }
    let src_frames = input.len() / src_channels;
    if src_frames == 0 {
        return Vec::new();
    }

    let dst_frames = ((src_frames as u64) * (TARGET_SAMPLE_RATE as u64) / (src_rate as u64))
        .max(1) as usize;
    let mut out = Vec::with_capacity(dst_frames * 2);

    for i in 0..dst_frames {
        let src_pos = (i as f64) * (src_rate as f64) / (TARGET_SAMPLE_RATE as f64);
        let idx0 = (src_pos.floor() as usize).min(src_frames - 1);
        let idx1 = (idx0 + 1).min(src_frames - 1);
        let frac = (src_pos - idx0 as f64) as f32;

        let l0 = input[idx0 * src_channels];
        let r0 = if src_channels >= 2 {
            input[idx0 * src_channels + 1]
        } else {
            l0
        };
        let l1 = input[idx1 * src_channels];
        let r1 = if src_channels >= 2 {
            input[idx1 * src_channels + 1]
        } else {
            l1
        };

        out.push(l0 + (l1 - l0) * frac);
        out.push(r0 + (r1 - r0) * frac);
    }

    out
}

pub fn mix_buffers_to_i16_pcm(
    mic: &mut VecDeque<f32>,
    sys: &mut VecDeque<f32>,
    use_mic: bool,
    use_sys: bool,
    mic_muted: bool,
    samples_needed: usize,
) -> Vec<u8> {
    let mut pcm = Vec::with_capacity(samples_needed * 2);
    for _ in 0..samples_needed {
        let m = if use_mic {
            let s = mic.pop_front().unwrap_or(0.0);
            if mic_muted { 0.0 } else { s }
        } else {
            0.0
        };
        let s = if use_sys {
            sys.pop_front().unwrap_or(0.0)
        } else {
            0.0
        };
        let mixed = (m + s).clamp(-1.0, 1.0);
        let sample_i16 = (mixed * 32767.0).round() as i16;
        pcm.extend_from_slice(&sample_i16.to_le_bytes());
    }
    pcm
}

pub struct AudioCaptureHub {
    mic_buf: Arc<Mutex<VecDeque<f32>>>,
    sys_buf: Arc<Mutex<VecDeque<f32>>>,
    use_mic: bool,
    use_sys: bool,
    mic_muted: Arc<AtomicBool>,
    workers: Vec<JoinHandle<()>>,
}

impl AudioCaptureHub {
    #[cfg(target_os = "windows")]
    pub fn start(
        record_mic: bool,
        record_system_audio: bool,
        stop_flag: Arc<AtomicBool>,
        paused_flag: Arc<AtomicBool>,
        mic_muted: Arc<AtomicBool>,
    ) -> Self {
        let mic_buf = Arc::new(Mutex::new(VecDeque::with_capacity(96_000)));
        let sys_buf = Arc::new(Mutex::new(VecDeque::with_capacity(96_000)));
        let mut workers = Vec::new();

        if record_mic {
            let buf = mic_buf.clone();
            let s = stop_flag.clone();
            let p = paused_flag.clone();
            workers.push(std::thread::spawn(move || {
                win_wasapi::capture_loop(false, buf, s, p);
            }));
        }

        if record_system_audio {
            let buf = sys_buf.clone();
            let s = stop_flag.clone();
            let p = paused_flag.clone();
            workers.push(std::thread::spawn(move || {
                win_wasapi::capture_loop(true, buf, s, p);
            }));
        }

        Self {
            mic_buf,
            sys_buf,
            use_mic: record_mic,
            use_sys: record_system_audio,
            mic_muted,
            workers,
        }
    }

    pub fn is_enabled(&self) -> bool {
        self.use_mic || self.use_sys
    }

    pub fn drain_chunk_pcm(&self) -> Vec<u8> {
        let samples_needed = AUDIO_CHUNK_FRAMES * (TARGET_CHANNELS as usize);
        let mut mic_guard = self.mic_buf.lock().ok();
        let mut sys_guard = self.sys_buf.lock().ok();
        let mut empty_a = VecDeque::new();
        let mut empty_b = VecDeque::new();

        let mic_ref = mic_guard.as_deref_mut().unwrap_or(&mut empty_a);
        let sys_ref = sys_guard.as_deref_mut().unwrap_or(&mut empty_b);

        mix_buffers_to_i16_pcm(
            mic_ref,
            sys_ref,
            self.use_mic,
            self.use_sys,
            self.mic_muted.load(Ordering::Relaxed),
            samples_needed,
        )
    }

    pub fn stop(mut self) {
        for h in self.workers.drain(..) {
            let _ = h.join();
        }
    }
}

#[cfg(target_os = "windows")]
mod win_wasapi {
    use std::collections::VecDeque;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};
    use std::time::Duration;

    use windows::Win32::Media::Audio::{
        eCapture, eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator,
        MMDeviceEnumerator, AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED,
        AUDCLNT_STREAMFLAGS_LOOPBACK, WAVEFORMATEX, WAVEFORMATEXTENSIBLE,
    };
    use windows::Win32::Media::KernelStreaming::WAVE_FORMAT_EXTENSIBLE;
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_MULTITHREADED,
    };

    use super::resample_to_stereo_48k;

    const MAX_QUEUE_SAMPLES: usize = 48_000 * 4;
    const WAVE_FORMAT_IEEE_FLOAT: u16 = 3;

    pub fn capture_loop(
        loopback: bool,
        target: Arc<Mutex<VecDeque<f32>>>,
        stop_flag: Arc<AtomicBool>,
        paused_flag: Arc<AtomicBool>,
    ) {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let _ = run_wasapi(loopback, target, stop_flag, paused_flag);
            CoUninitialize();
        }
    }

    unsafe fn run_wasapi(
        loopback: bool,
        target: Arc<Mutex<VecDeque<f32>>>,
        stop_flag: Arc<AtomicBool>,
        paused_flag: Arc<AtomicBool>,
    ) -> windows::core::Result<()> {
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let flow = if loopback { eRender } else { eCapture };
        let device = enumerator.GetDefaultAudioEndpoint(flow, eConsole)?;
        let client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
        let mix_fmt_ptr = client.GetMixFormat()?;
        let mix_fmt: WAVEFORMATEX = *mix_fmt_ptr;

        let channels = mix_fmt.nChannels as usize;
        let sample_rate = mix_fmt.nSamplesPerSec;
        let bits = mix_fmt.wBitsPerSample;
        let is_float = is_ieee_float(mix_fmt_ptr);

        let flags = if loopback {
            AUDCLNT_STREAMFLAGS_LOOPBACK
        } else {
            0
        };
        let hns_buffer_duration = 1_000_000;
        client.Initialize(
            AUDCLNT_SHAREMODE_SHARED,
            flags,
            hns_buffer_duration,
            0,
            mix_fmt_ptr,
            None,
        )?;
        CoTaskMemFree(Some(mix_fmt_ptr as *const _));

        let capture: IAudioCaptureClient = client.GetService()?;
        client.Start()?;

        while !stop_flag.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(10));
            let mut packet_len = capture.GetNextPacketSize()?;
            while packet_len > 0 {
                let mut data_ptr = std::ptr::null_mut();
                let mut num_frames = 0u32;
                let mut buf_flags = 0u32;
                capture.GetBuffer(&mut data_ptr, &mut num_frames, &mut buf_flags, None, None)?;

                if !paused_flag.load(Ordering::Relaxed) && num_frames > 0 && channels > 0 {
                    let total_samples = (num_frames as usize) * channels;
                    let mut floats = Vec::with_capacity(total_samples);

                    if (buf_flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32)) != 0 || data_ptr.is_null() {
                        floats.resize(total_samples, 0.0);
                    } else if is_float && bits == 32 {
                        let slice = std::slice::from_raw_parts(data_ptr as *const f32, total_samples);
                        floats.extend_from_slice(slice);
                    } else if bits == 16 {
                        let slice = std::slice::from_raw_parts(data_ptr as *const i16, total_samples);
                        for &s in slice {
                            floats.push(s as f32 / 32768.0);
                        }
                    } else {
                        floats.resize(total_samples, 0.0);
                    }

                    let resampled = resample_to_stereo_48k(&floats, sample_rate, channels);
                    if let Ok(mut queue) = target.lock() {
                        for s in resampled {
                            if queue.len() >= MAX_QUEUE_SAMPLES {
                                queue.pop_front();
                            }
                            queue.push_back(s);
                        }
                    }
                }

                capture.ReleaseBuffer(num_frames)?;
                packet_len = capture.GetNextPacketSize()?;
            }
        }

        let _ = client.Stop();
        Ok(())
    }

    unsafe fn is_ieee_float(fmt: *const WAVEFORMATEX) -> bool {
        let tag = (*fmt).wFormatTag;
        if tag == WAVE_FORMAT_IEEE_FLOAT {
            return true;
        }
        if tag as u32 == WAVE_FORMAT_EXTENSIBLE {
            let ext = &*(fmt as *const WAVEFORMATEXTENSIBLE);
            let sub = ext.SubFormat;
            return sub.data1 == 0x0000_0003;
        }
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resamples_mono_and_mixes_mic_plus_system_audio() {
        let mono_44k = vec![0.5f32; 441];
        let stereo_48k = resample_to_stereo_48k(&mono_44k, 44_100, 1);
        assert!(stereo_48k.len() >= 950 && stereo_48k.len() <= 970);

        let mut mic = VecDeque::from(vec![0.4f32, 0.4]);
        let mut sys = VecDeque::from(vec![0.3f32, 0.3]);
        let pcm = mix_buffers_to_i16_pcm(&mut mic, &mut sys, true, true, false, 2);
        assert_eq!(pcm.len(), 4);
        let sample = i16::from_le_bytes([pcm[0], pcm[1]]);
        assert!(sample > 20_000);

        let mut mic2 = VecDeque::from(vec![0.4f32, 0.4]);
        let mut sys2 = VecDeque::from(vec![0.3f32, 0.3]);
        let pcm_muted = mix_buffers_to_i16_pcm(&mut mic2, &mut sys2, true, true, true, 2);
        let muted_sample = i16::from_le_bytes([pcm_muted[0], pcm_muted[1]]);
        assert!(muted_sample < sample);
    }
}
