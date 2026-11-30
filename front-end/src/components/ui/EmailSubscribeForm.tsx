
import type { FormEvent } from 'react';

export function EmailSubscribeForm() {

  // This function runs when the user clicks Subscribe
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
  }

  return (
    <form
      className="flex gap-space-xs"
      onSubmit={handleSubmit}
    >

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
        className="w-full px-space-md py-2.5 rounded-lg bg-inverse-surface border border-outline/30 font-body-sm text-body-sm text-surface-container-lowest placeholder:text-on-secondary-container focus:outline-none focus:border-primary-container"
      />

      {/* Subscribe button */}
      <button
        type="submit"
        className="px-space-md py-2.5 rounded-lg bg-primary-container text-on-primary-fixed font-label-md text-label-md hover:bg-primary-fixed-dim transition-colors"
      >
        Subscribe
      </button>

    </form>
  );
}
