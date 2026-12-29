use serde::Serialize;
use tauri::AppHandle;

#[cfg(target_os = "windows")]
use tauri::Emitter;

#[cfg(target_os = "windows")]
use crate::recorder::EVENT_MOUSE_CLICK;

use crate::domain::error::AppResult;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MouseClickEvent {
    pub x: i32,
    pub y: i32,
    pub button: &'static str,
}

pub struct MouseHookGuard {
    #[cfg(target_os = "windows")]
    thread_id: u32,
    #[cfg(target_os = "windows")]
    handle: Option<std::thread::JoinHandle<()>>,
}

impl Drop for MouseHookGuard {
    fn drop(&mut self) {
        #[cfg(target_os = "windows")]
        {
            use windows::Win32::Foundation::{LPARAM, WPARAM};
            use windows::Win32::UI::WindowsAndMessaging::{PostThreadMessageW, WM_QUIT};

            if self.thread_id != 0 {
                unsafe {
                    let _ = PostThreadMessageW(self.thread_id, WM_QUIT, WPARAM(0), LPARAM(0));
                }
            }
            if let Some(h) = self.handle.take() {
                let _ = h.join();
            }
        }
    }
}

#[cfg(target_os = "windows")]
mod win_hook {
    use std::sync::Mutex;

    use tauri::AppHandle;
    use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, MSLLHOOKSTRUCT, WM_LBUTTONDOWN, WM_RBUTTONDOWN,
    };

    use super::*;

    static HOOK_APP: Mutex<Option<AppHandle>> = Mutex::new(None);

    pub fn set_app(app: Option<AppHandle>) {
        if let Ok(mut guard) = HOOK_APP.lock() {
            *guard = app;
        }
    }

    pub unsafe extern "system" fn low_level_mouse_proc(
        code: i32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        if code >= 0 {
            let msg = wparam.0 as u32;
            let button = match msg {
                WM_LBUTTONDOWN => Some("left"),
                WM_RBUTTONDOWN => Some("right"),
                _ => None,
            };
            if let Some(btn) = button {
                let info = &*(lparam.0 as *const MSLLHOOKSTRUCT);
                if let Ok(guard) = HOOK_APP.lock() {
                    if let Some(app) = guard.as_ref() {
                        let _ = app.emit(
                            EVENT_MOUSE_CLICK,
                            MouseClickEvent {
                                x: info.pt.x,
                                y: info.pt.y,
                                button: btn,
                            },
                        );
                    }
                }
            }
        }
        CallNextHookEx(None, code, wparam, lparam)
    }
}

pub fn start_mouse_hook(app: AppHandle) -> AppResult<MouseHookGuard> {
    #[cfg(target_os = "windows")]
    {
        use std::sync::mpsc;
        use windows::Win32::System::Threading::GetCurrentThreadId;
        use windows::Win32::UI::WindowsAndMessaging::{
            GetMessageW, SetWindowsHookExW, UnhookWindowsHookEx, MSG, WH_MOUSE_LL,
        };

        win_hook::set_app(Some(app));
        let (tx, rx) = mpsc::channel::<u32>();

        let handle = std::thread::spawn(move || unsafe {
            let tid = GetCurrentThreadId();
            let _ = tx.send(tid);
            let Ok(hook) = SetWindowsHookExW(WH_MOUSE_LL, Some(win_hook::low_level_mouse_proc), None, 0) else {
                return;
            };
            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {}
            let _ = UnhookWindowsHookEx(hook);
            win_hook::set_app(None);
        });

        let thread_id = rx.recv().unwrap_or(0);
        Ok(MouseHookGuard {
            thread_id,
            handle: Some(handle),
        })
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
        Ok(MouseHookGuard {})
    }
}
