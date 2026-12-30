use crate::domain::error::{AppResult, PinfoldError};

#[cfg(target_os = "windows")]
pub fn extract_text_from_png(png_bytes: &[u8]) -> AppResult<String> {
    use windows::Graphics::Imaging::{BitmapDecoder, BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::{DataWriter, InMemoryRandomAccessStream};

    if png_bytes.is_empty() {
        return Err(PinfoldError::Validation("Görsel verisi boş.".to_string()));
    }

    let engine = OcrEngine::TryCreateFromUserProfileLanguages().map_err(|e| {
        PinfoldError::Window(format!(
            "Yerel OCR motoru başlatılamadı (Windows dil paketi gerekli): {}",
            e
        ))
    })?;

    let stream = InMemoryRandomAccessStream::new()
        .map_err(|e| PinfoldError::Window(format!("OCR akışı oluşturulamadı: {}", e)))?;
    let writer = DataWriter::CreateDataWriter(&stream)
        .map_err(|e| PinfoldError::Window(format!("OCR yazıcısı oluşturulamadı: {}", e)))?;
    writer
        .WriteBytes(png_bytes)
        .map_err(|e| PinfoldError::Window(format!("OCR verisi yazılamadı: {}", e)))?;
    writer
        .StoreAsync()
        .map_err(|e| PinfoldError::Window(format!("OCR StoreAsync hatası: {}", e)))?
        .join()
        .map_err(|e| PinfoldError::Window(format!("OCR kayıt hatası: {}", e)))?;
    writer
        .FlushAsync()
        .map_err(|e| PinfoldError::Window(format!("OCR FlushAsync hatası: {}", e)))?
        .join()
        .map_err(|e| PinfoldError::Window(format!("OCR flush hatası: {}", e)))?;
    let _ = writer.DetachStream();
    stream
        .Seek(0)
        .map_err(|e| PinfoldError::Window(format!("OCR akış başa sarılamadı: {}", e)))?;

    let decoder = BitmapDecoder::CreateAsync(&stream)
        .map_err(|e| PinfoldError::Window(format!("OCR görsel çözücü hatası: {}", e)))?
        .join()
        .map_err(|e| PinfoldError::Window(format!("OCR görsel açılamadı: {}", e)))?;

    let raw_bitmap = decoder
        .GetSoftwareBitmapAsync()
        .map_err(|e| PinfoldError::Window(format!("Bitmap alınamadı: {}", e)))?
        .join()
        .map_err(|e| PinfoldError::Window(format!("Bitmap dönüştürülemedi: {}", e)))?;

    let bitmap = SoftwareBitmap::Convert(&raw_bitmap, BitmapPixelFormat::Bgra8)
        .unwrap_or(raw_bitmap);

    let result = engine
        .RecognizeAsync(&bitmap)
        .map_err(|e| PinfoldError::Window(format!("OCR başlatılamadı: {}", e)))?
        .join()
        .map_err(|e| PinfoldError::Window(format!("OCR işlemi başarısız: {}", e)))?;

    let lines = result
        .Lines()
        .map_err(|e| PinfoldError::Window(format!("OCR satırları okunamadı: {}", e)))?;

    let mut out = Vec::new();
    for line in lines {
        if let Ok(text) = line.Text() {
            let s = text.to_string();
            if !s.trim().is_empty() {
                out.push(s);
            }
        }
    }

    Ok(out.join("\n"))
}

#[cfg(target_os = "macos")]
pub fn extract_text_from_png(png_bytes: &[u8]) -> AppResult<String> {
    use std::fs;
    use std::process::Command;
    use uuid::Uuid;

    if png_bytes.is_empty() {
        return Err(PinfoldError::Validation("Görsel verisi boş.".to_string()));
    }

    let tmp = std::env::temp_dir().join(format!("pinfold-ocr-{}.png", Uuid::new_v4()));
    fs::write(&tmp, png_bytes)?;

    let swift_code = r#"
import Foundation
import Vision
import AppKit

let path = CommandLine.arguments[1]
guard let img = NSImage(contentsOfFile: path),
      let cgImg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    exit(1)
}
let req = VNRecognizeTextRequest()
req.recognitionLevel = .accurate
req.usesLanguageCorrection = true
let handler = VNImageRequestHandler(cgImage: cgImg, options: [:])
try handler.perform([req])
let lines = (req.results ?? []).compactMap { $0.topCandidates(1).first?.string }
print(lines.joined(separator: "\n"))
"#;

    let output = Command::new("swift")
        .args(["-e", swift_code, &tmp.to_string_lossy()])
        .output();
    let _ = fs::remove_file(&tmp);

    let out = output.map_err(|e| PinfoldError::Window(format!("macOS OCR çalıştırılamadı: {}", e)))?;
    if !out.status.success() {
        return Err(PinfoldError::Window("macOS OCR metin okuyamadı.".to_string()));
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
pub fn extract_text_from_png(_png_bytes: &[u8]) -> AppResult<String> {
    Err(PinfoldError::Window(
        "Yerel OCR bu işletim sisteminde desteklenmiyor.".to_string(),
    ))
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::*;
    use crate::capture::encode_rgba_to_png;

    #[test]
    fn windows_ocr_handles_blank_png_cleanly() {
        let rgba = vec![255u8; 64 * 64 * 4];
        let png = encode_rgba_to_png(64, 64, &rgba).expect("png");
        let text = extract_text_from_png(&png).expect("ocr");
        assert!(text.is_empty());
    }
}
