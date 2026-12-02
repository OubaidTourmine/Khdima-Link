type SectionEyebrowProps = {
  children: string;
};

export function SectionEyebrow({ children }: SectionEyebrowProps) {
  return (
    <div className="flex items-center gap-space-xs">
      <span className="w-2.5 h-2.5 rounded-full bg-primary-container" />
      <span className="font-label-md text-label-md uppercase tracking-wider text-secondary font-bold">{children}</span>
    </div>
  );
}
