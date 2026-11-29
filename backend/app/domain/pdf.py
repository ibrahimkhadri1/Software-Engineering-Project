from io import BytesIO

from pypdf import PdfReader


class PdfError(ValueError):
    pass


def pdf_text(data: bytes, max_pages: int = 50) -> str:
    if not data.startswith(b"%PDF"):
        raise PdfError("Not a PDF")
    try:
        reader = PdfReader(BytesIO(data))
        if reader.is_encrypted:
            raise PdfError("Password-protected PDF")
        if len(reader.pages) > max_pages:
            raise PdfError(f"PDF over {max_pages} pages")
        # Layout mode rebuilds lines from positions; plain mode breaks after every word of a Google Docs export.
        text = "\n".join(page.extract_text(extraction_mode="layout", layout_mode_space_vertically=False)
                         for page in reader.pages)
    except PdfError:
        raise
    except Exception as e:  # pypdf raises assorted error types on malformed input
        raise PdfError("Unreadable PDF") from e
    if not text.strip():
        raise PdfError("No text found in the PDF")
    return text
