import { useEffect, useState } from 'react';
import { Icon } from '../../components/ui/Icon';
import { LegalDocument } from './LegalDocument';

const contacts = [
  { label: 'Email', value: 'KhdimaLink@mail.com', icon: 'mail' },
  { label: 'Phone', value: '+212 6 61 00 00 00', icon: 'call' },
  { label: 'Alternate phone', value: '+212 7 00 00 00 00', icon: 'call' },
];

function ContactRow({ label, value, icon }: typeof contacts[number]) {
  const [feedback, setFeedback] = useState('');
  const href = value.includes('@') ? `mailto:${value}` : `tel:${value.replaceAll(' ', '')}`;

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(''), 2500);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  async function copyContact() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback('Copied');
    } catch {
      setFeedback('Select the text to copy it manually.');
    }
  }

  return (
    <div className="flex items-center gap-3 py-6 first:pt-0 last:pb-0 sm:gap-5">
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-container/50 text-primary sm:size-14 sm:rounded-2xl"
      >
        <Icon name={icon} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-label-md text-secondary">{label}</p>
        <div className="mt-1">
          <a
            href={href}
            className="text-base font-bold tracking-tight text-on-surface underline-offset-4 hover:underline sm:text-xl [overflow-wrap:anywhere]"
          >
            {value}
          </a>
          <span role="status" className="block text-sm text-primary">{feedback}</span>
        </div>
      </div>
      <button
        type="button"
        onClick={copyContact}
        aria-label={`Copy ${label.toLowerCase()}`}
        title={`Copy ${label.toLowerCase()}`}
        className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-outline-variant/40 text-secondary transition-colors hover:bg-surface-container-low hover:text-on-surface focus-visible:outline-primary"
      >
        <Icon name={feedback === 'Copied' ? 'check' : 'content_copy'} className="text-[20px]" />
      </button>
    </div>
  );
}

export function ContactUs() {
  return (
    <LegalDocument
      compact
      eyebrow="Support"
      title="Contact Us"
      description="Email the KhdimaLink team or call either number below."
    >
      <address className="not-italic">
        <div className="divide-y divide-outline-variant/30">
          {contacts.map((contact) => (
            <ContactRow key={contact.value} {...contact} />
          ))}
        </div>
      </address>
    </LegalDocument>
  );
}
