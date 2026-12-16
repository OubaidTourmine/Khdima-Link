
export function EmailSubscribeForm() {
  return (
    <fieldset disabled title="Newsletter coming soon" className="flex min-w-0 gap-1">

      {/* Email label */}
      <label
        className="sr-only"
        htmlFor="footer-email"
      >
        Your email address
      </label>

      {/* Email input */}
      <input
        id="footer-email"
        type="email"
        placeholder="Your email address"
        className="min-w-0 flex-1 rounded-lg border border-white/20 px-3 py-2.5 text-body-sm placeholder:text-white/70"
      />

      {/* Subscribe button */}
      <button
        type="submit"
        className="px-space-md py-2.5 rounded-lg bg-primary-container text-on-primary-fixed font-label-md text-label-md hover:bg-primary-fixed-dim transition-colors"
      >
        Subscribe
      </button>

    </fieldset>
  );
}
