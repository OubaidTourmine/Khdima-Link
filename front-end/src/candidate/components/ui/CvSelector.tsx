import type { HiringCv } from '../../types/application';


interface CvSelectorProps {
  cvs: HiringCv[];
  selectedCvId: number | null;
  onSelect: (cvId: number) => void;
  disabled: boolean;
}


export default function CvSelector({
  cvs,
  selectedCvId,
  onSelect,
  disabled,
}: CvSelectorProps) {
  return (
    <div className="mt-5 space-y-3">
      {cvs.map((cv) => (
        <label
          key={cv.id}
          className="flex cursor-pointer items-center gap-2 rounded-xl bg-[#f5f3ff] p-3 sm:gap-4 sm:p-4"
        >
          <div className="hidden size-12 shrink-0 items-center justify-center rounded-xl bg-[#efeb9c] sm:flex">
            <span className="text-xl">▤</span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="break-all font-semibold text-slate-900">
                {cv.filename}
              </p>

              {cv.isDefault && (
                <span className="rounded-full bg-[#e6e5ff] px-2 py-1 text-xs font-semibold">
                  Default
                </span>
              )}
            </div>

            <p className="mt-1 text-sm text-slate-500">
              {Math.round(cv.sizeBytes / 1024)} KB
            </p>
          </div>

          <input
            type="radio"
            name="selectedCv"
            value={cv.id}
            checked={selectedCvId === cv.id}
            onChange={() => onSelect(cv.id)}
            disabled={disabled}
            aria-label={`Select ${cv.filename}`}
            className="h-5 w-5 shrink-0 accent-slate-900"
          />
        </label>
      ))}
    </div>
  );
}
