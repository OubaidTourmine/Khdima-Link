import { useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';


export interface CvUploderProps {
    onUpload: (file: File) => void;  /* this function for receive the cv and passes it to the parent component */
    disabled: boolean;
}


export function CvUploader ({onUpload, disabled}: CvUploderProps) {

    const [error, setError] = useState<string | null>(null);

  function validateFile(file: File) {
    if (disabled) return;
    if (!/\.pdf$/i.test(file.name)) {
      setError('Please upload a PDF file.');
      return;
    }

    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      setError('Choose a non-empty PDF file of 5 MB or less.');
      return;
    }

    setError(null);
    onUpload(file);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (file) {
      validateFile(file);
    }

    // Allow selecting the same file again.
    event.target.value = '';
  }

  function handleDragOver(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();

    const file = event.dataTransfer.files[0];

    if (file) {
      validateFile(file);
    }
  }

  return (
    <div className="mt-8">
      <label
        htmlFor="cv-upload"
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 p-6 text-center transition hover:border-[#c8c4ff] hover:bg-[#faf9ff] focus-within:ring-2 focus-within:ring-[#c8c4ff]"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#eeecff] text-2xl text-slate-600">
          ⇧
        </div>

        <p className="mt-3 font-semibold text-slate-900">
          Upload New CV
        </p>

        <p className="mt-1 text-sm text-slate-500">
          Drag and drop or click to upload a PDF (max 5 MB).
        </p>

        <input
          id="cv-upload"
          type="file"
          accept=".pdf,application/pdf"
          disabled={disabled}
          onChange={handleFileChange}
          className="sr-only"
        />
      </label>

      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}

    </div>
  );
}
