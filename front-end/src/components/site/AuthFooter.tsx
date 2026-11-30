export function AuthFooter() {
  return (
    <footer className="mt-6 flex w-full max-w-md justify-end gap-3 border-t border-outline-variant/30 pt-4 text-xs text-secondary">
      <a
        href="/privacy-policy"
        className="no-underline hover:text-on-surface hover:underline"
      >
        Privacy
      </a>

      <a
        href="/terms"
        className="no-underline hover:text-on-surface hover:underline"
      >
        Terms
      </a>
    </footer>
  );
}