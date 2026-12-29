pub mod audio;
#[cfg(target_os = "macos")]
pub mod macos_encoder;
pub mod mouse_hook;
#[cfg(target_os = "windows")]
pub mod windows_encoder;

use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

use crate::capture::media_url_for_attachment;
use crate::domain::error::{AppResult, PinfoldError};

pub const PENDING_VIDEO_KEY: &str = "__pending_video__.mp4";
pub const EVENT_RECORDING_STATE: &str = "pinfold:recording-state";
pub const EVENT_MOUSE_CLICK: &str = "pinfold:mouse-click";
pub const EVENT_RECORDING_DRAW_COMMAND: &str = "pinfold:recording-draw-command";

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingConfig {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub show_cursor: bool,
    pub show_clicks: bool,
    pub record_mic: bool,
    pub record_system_audio: bool,
    pub initial_annotations_json: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingVideoPayload {
    pub video_url: String,
    pub file_path: String,
    pub width: u32,
    pub height: u32,
    pub duration_ms: u64,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingStatusPayload {
    pub active: bool,
    pub paused: bool,
    pub draw_mode: bool,
    pub mic_muted: bool,
    pub show_clicks: bool,
    pub region_x: i32,
    pub region_y: i32,
    pub region_w: u32,
    pub region_h: u32,
    pub initial_annotations_json: Option<String>,
}

struct ActiveRecording {
    config: RecordingConfig,
    output_path: PathBuf,
    stop_flag: Arc<AtomicBool>,
    paused_flag: Arc<AtomicBool>,
    mic_muted_flag: Arc<AtomicBool>,
    draw_mode: bool,
    started_at: Instant,
    paused_since: Option<Instant>,
    accumulated_pause: Duration,
    worker: Option<JoinHandle<AppResult<(u32, u32)>>>,
    mouse_hook: Option<mouse_hook::MouseHookGuard>,
}

#[derive(Default)]
pub struct RecorderState {
    active: Mutex<Option<ActiveRecording>>,
    pending_video: Mutex<Option<PendingVideoPayload>>,
}

impl RecorderState {
    pub fn is_recording(&self) -> bool {
        self.active.lock().map(|g| g.is_some()).unwrap_or(false)
    }

    pub fn get_status(&self) -> Option<RecordingStatusPayload> {
        let guard = self.active.lock().ok()?;
        let rec = guard.as_ref()?;
        Some(RecordingStatusPayload {
            active: true,
            paused: rec.paused_flag.load(Ordering::Relaxed),
            draw_mode: rec.draw_mode,
            mic_muted: rec.mic_muted_flag.load(Ordering::Relaxed),
            show_clicks: rec.config.show_clicks,
            region_x: rec.config.x,
            region_y: rec.config.y,
            region_w: rec.config.width,
            region_h: rec.config.height,
            initial_annotations_json: rec.config.initial_annotations_json.clone(),
        })
    }

    pub fn start(&self, app: &AppHandle, mut config: RecordingConfig) -> AppResult<()> {
        if self.is_recording() {
            return Err(PinfoldError::Validation(
                "Zaten devam eden bir ekran kaydı var.".to_string(),
            ));
        }

        config.width = (config.width.max(64)) & !1;
        config.height = (config.height.max(64)) & !1;
        config.fps = if config.fps >= 50 { 60 } else { 30 };

        self.clear_pending_video();

        let temp_dir = std::env::temp_dir().join("pinfold-recordings");
        fs::create_dir_all(&temp_dir)?;
        let output_path = temp_dir.join(format!("pinfold-{}.mp4", Uuid::new_v4()));

        let stop_flag = Arc::new(AtomicBool::new(false));
        let paused_flag = Arc::new(AtomicBool::new(false));
        let mic_muted_flag = Arc::new(AtomicBool::new(false));

        let hook_guard = if config.show_clicks {
            mouse_hook::start_mouse_hook(app.clone()).ok()
        } else {
            None
        };

        let worker_cfg = config.clone();
        let worker_out = output_path.clone();
        let w_stop = stop_flag.clone();
        let w_paused = paused_flag.clone();
        let w_muted = mic_muted_flag.clone();

        let worker = std::thread::spawn(move || {
            #[cfg(target_os = "windows")]
            {
                windows_encoder::record_mp4(worker_cfg, &worker_out, w_stop, w_paused, w_muted)
            }
            #[cfg(target_os = "macos")]
            {
                macos_encoder::record_mp4(worker_cfg, &worker_out, w_stop, w_paused, w_muted)
            }
            #[cfg(not(any(target_os = "windows", target_os = "macos")))]
            {
                let _ = (worker_cfg, worker_out, w_stop, w_paused, w_muted);
                Err(PinfoldError::Window(
                    "Ekran kaydı bu işletim sisteminde desteklenmiyor.".to_string(),
                ))
            }
        });

        let status = RecordingStatusPayload {
            active: true,
            paused: false,
            draw_mode: false,
            mic_muted: false,
            show_clicks: config.show_clicks,
            region_x: config.x,
            region_y: config.y,
            region_w: config.width,
            region_h: config.height,
            initial_annotations_json: config.initial_annotations_json.clone(),
        };

        if let Ok(mut guard) = self.active.lock() {
            *guard = Some(ActiveRecording {
                config,
                output_path,
                stop_flag,
                paused_flag,
                mic_muted_flag,
                draw_mode: false,
                started_at: Instant::now(),
                paused_since: None,
                accumulated_pause: Duration::ZERO,
                worker: Some(worker),
                mouse_hook: hook_guard,
            });
        }

        let _ = app.emit(EVENT_RECORDING_STATE, &status);
        Ok(())
    }

    pub fn set_paused(&self, app: &AppHandle, paused: bool) -> AppResult<RecordingStatusPayload> {
        let mut guard = self.active.lock().map_err(|_| PinfoldError::LockPoisoned)?;
        let rec = guard
            .as_mut()
            .ok_or_else(|| PinfoldError::NotFound("Aktif ekran kaydı bulunamadı.".to_string()))?;

        let was_paused = rec.paused_flag.swap(paused, Ordering::SeqCst);
        if paused && !was_paused {
            rec.paused_since = Some(Instant::now());
        } else if !paused && was_paused {
            if let Some(since) = rec.paused_since.take() {
                rec.accumulated_pause += since.elapsed();
            }
        }

        let status = RecordingStatusPayload {
            active: true,
            paused,
            draw_mode: rec.draw_mode,
            mic_muted: rec.mic_muted_flag.load(Ordering::Relaxed),
            show_clicks: rec.config.show_clicks,
            region_x: rec.config.x,
            region_y: rec.config.y,
            region_w: rec.config.width,
            region_h: rec.config.height,
            initial_annotations_json: None,
        };
        drop(guard);
        let _ = app.emit(EVENT_RECORDING_STATE, &status);
        Ok(status)
    }

    pub fn set_draw_mode(&self, app: &AppHandle, enabled: bool) -> AppResult<RecordingStatusPayload> {
        let mut guard = self.active.lock().map_err(|_| PinfoldError::LockPoisoned)?;
        let rec = guard
            .as_mut()
            .ok_or_else(|| PinfoldError::NotFound("Aktif ekran kaydı bulunamadı.".to_string()))?;
        rec.draw_mode = enabled;
        let status = RecordingStatusPayload {
            active: true,
            paused: rec.paused_flag.load(Ordering::Relaxed),
            draw_mode: enabled,
            mic_muted: rec.mic_muted_flag.load(Ordering::Relaxed),
            show_clicks: rec.config.show_clicks,
            region_x: rec.config.x,
            region_y: rec.config.y,
            region_w: rec.config.width,
            region_h: rec.config.height,
            initial_annotations_json: None,
        };
        drop(guard);
        let _ = app.emit(EVENT_RECORDING_STATE, &status);
        Ok(status)
    }

    pub fn set_mic_muted(&self, app: &AppHandle, muted: bool) -> AppResult<RecordingStatusPayload> {
        let guard = self.active.lock().map_err(|_| PinfoldError::LockPoisoned)?;
        let rec = guard
            .as_ref()
            .ok_or_else(|| PinfoldError::NotFound("Aktif ekran kaydı bulunamadı.".to_string()))?;
        rec.mic_muted_flag.store(muted, Ordering::Relaxed);
        let status = RecordingStatusPayload {
            active: true,
            paused: rec.paused_flag.load(Ordering::Relaxed),
            draw_mode: rec.draw_mode,
            mic_muted: muted,
            show_clicks: rec.config.show_clicks,
            region_x: rec.config.x,
            region_y: rec.config.y,
            region_w: rec.config.width,
            region_h: rec.config.height,
            initial_annotations_json: None,
        };
        drop(guard);
        let _ = app.emit(EVENT_RECORDING_STATE, &status);
        Ok(status)
    }

    pub fn stop(&self) -> AppResult<PendingVideoPayload> {
        let mut rec = {
            let mut guard = self.active.lock().map_err(|_| PinfoldError::LockPoisoned)?;
            guard
                .take()
                .ok_or_else(|| PinfoldError::NotFound("Aktif ekran kaydı bulunamadı.".to_string()))?
        };

        rec.stop_flag.store(true, Ordering::SeqCst);
        drop(rec.mouse_hook.take());

        let (width, height) = if let Some(handle) = rec.worker.take() {
            handle
                .join()
                .map_err(|_| PinfoldError::Window("Kayıt iş parçacığı beklenmedik şekilde sonlandı.".to_string()))??
        } else {
            (rec.config.width, rec.config.height)
        };

        let mut total_pause = rec.accumulated_pause;
        if let Some(since) = rec.paused_since {
            total_pause += since.elapsed();
        }
        let duration_ms = rec
            .started_at
            .elapsed()
            .saturating_sub(total_pause)
            .as_millis() as u64;

        let size_bytes = fs::metadata(&rec.output_path).map(|m| m.len()).unwrap_or(0);
        if size_bytes == 0 {
            return Err(PinfoldError::Window(
                "Video dosyası oluşturulamadı.".to_string(),
            ));
        }

        let nonce = chrono::Local::now().timestamp_millis();
        let payload = PendingVideoPayload {
            video_url: format!("{}?t={}", media_url_for_attachment(PENDING_VIDEO_KEY), nonce),
            file_path: rec.output_path.to_string_lossy().to_string(),
            width,
            height,
            duration_ms,
            size_bytes,
        };

        if let Ok(mut pending) = self.pending_video.lock() {
            *pending = Some(payload.clone());
        }

        Ok(payload)
    }

    pub fn cancel(&self) -> AppResult<()> {
        let rec_opt = {
            let mut guard = self.active.lock().map_err(|_| PinfoldError::LockPoisoned)?;
            guard.take()
        };

        if let Some(mut rec) = rec_opt {
            rec.stop_flag.store(true, Ordering::SeqCst);
            drop(rec.mouse_hook.take());
            if let Some(handle) = rec.worker.take() {
                let _ = handle.join();
            }
            let _ = fs::remove_file(&rec.output_path);
        }

        self.clear_pending_video();
        Ok(())
    }

    pub fn get_pending_video(&self) -> Option<PendingVideoPayload> {
        self.pending_video.lock().ok().and_then(|g| g.clone())
    }

    pub fn get_pending_video_bytes(&self) -> Option<Vec<u8>> {
        let path = self
            .pending_video
            .lock()
            .ok()
            .and_then(|g| g.as_ref().map(|p| PathBuf::from(&p.file_path)))?;
        fs::read(path).ok()
    }

    pub fn clear_pending_video(&self) {
        if let Ok(mut guard) = self.pending_video.lock() {
            if let Some(prev) = guard.take() {
                let _ = fs::remove_file(prev.file_path);
            }
        }
    }
}
