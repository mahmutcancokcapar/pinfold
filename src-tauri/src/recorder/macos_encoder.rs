use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use crate::domain::error::{AppResult, PinfoldError};
use crate::recorder::RecordingConfig;

pub fn record_mp4(
    config: RecordingConfig,
    output_path: &Path,
    stop_flag: Arc<AtomicBool>,
    _paused_flag: Arc<AtomicBool>,
    _mic_muted_flag: Arc<AtomicBool>,
) -> AppResult<(u32, u32)> {
    let width = (config.width.max(64)) & !1;
    let height = (config.height.max(64)) & !1;

    let mut cmd = Command::new("/usr/sbin/screencapture");
    cmd.arg("-v");
    cmd.arg("-x");
    if config.show_cursor {
        cmd.arg("-C");
    }
    if config.record_mic || config.record_system_audio {
        cmd.arg("-g");
    }
    cmd.arg("-R");
    cmd.arg(format!("{},{},{},{}", config.x, config.y, width, height));
    cmd.arg(output_path);

    let mut child = cmd
        .spawn()
        .map_err(|e| PinfoldError::Window(format!("macOS ekran kaydı başlatılamadı: {}", e)))?;

    while !stop_flag.load(Ordering::Relaxed) {
        if let Ok(Some(_)) = child.try_wait() {
            break;
        }
        std::thread::sleep(Duration::from_millis(50));
    }

    let pid = child.id();
    let _ = Command::new("/bin/kill")
        .args(["-INT", &pid.to_string()])
        .status();
    let _ = child.wait();

    Ok((width, height))
}
