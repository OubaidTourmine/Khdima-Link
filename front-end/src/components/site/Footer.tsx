
import { EmailSubscribeForm } from '../ui/EmailSubscribeForm';
import { FooterLinkList } from '../ui/FooterLinkList';
import { Logo } from '../ui/Logo';
import { SocialLink } from '../ui/SocialLink';

// Show or hide the Stay Updated section
const isStayUpdatedVisible = false;

export function Footer() {
  return (
    <footer className="w-full bg-inverse-surface text-inverse-on-surface pt-space-xl pb-space-lg">

      {/* Main footer container */}
      <div className="max-w-[1440px] 2xl:max-w-[1600px] mx-auto px-gutter">

        {/* Footer columns */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-space-xl pb-space-xl border-b border-outline/20">

          {/* Logo and description */}
          <div className="flex flex-col gap-space-md">

            <Logo light />

            <p className="font-body-md text-body-md text-on-secondary-container max-w-sm">
              Connecting ambitions with extraordinary opportunities through intelligent talent matching.
            </p>

          </div>

          {/* Quick Links */}
          <FooterLinkList
            title="Quick Links"
            links={[
              'Find Job',
              'Post a Job',
              'Browse Companies',
              'Salary Guide'
            ]}
          />

          {/* Legal and Support links */}
          <FooterLinkList
            title="Legal & Support"
            links={[
              'Privacy Policy',
              'Terms of Service',
              'Help & FAQ',
              'Contact Us'
            ]}
          />

          {/* Stay Updated section */}
          {isStayUpdatedVisible && (
            <div className="flex flex-col gap-space-md">

              <h4 className="font-label-lg text-label-lg text-surface-container-lowest font-bold">
                Stay Updated
              </h4>

              <EmailSubscribeForm />

              {/* Social links */}
              <div className="flex items-center gap-space-sm pt-space-xs">

                <SocialLink label="Chat" icon="chat" />
                <SocialLink label="Work" icon="work" />
                <SocialLink label="Code" icon="code" />
                <SocialLink label="Palette" icon="palette" />

              </div>
            </div>
          )}

        </div>

        {/* Footer bottom */}
        <div className="pt-space-lg flex flex-col sm:flex-row items-center justify-between text-on-secondary-container font-body-sm text-body-sm">

          {/* Copyright */}
          <span>
            © 2026 MatchTalent Inc. All rights reserved.
          </span>

          {/* Bottom links */}
          <div className="flex gap-space-md mt-space-sm sm:mt-0">

            <a
              href="#!"
              className="hover:text-surface-container-lowest transition-colors"
            >
              Privacy
            </a>

            <a
              href="#!"
              className="hover:text-surface-container-lowest transition-colors"
            >
              Terms
            </a>

            <a
              href="#!"
              className="hover:text-surface-container-lowest transition-colors"
            >
              Cookies
            </a>

          </div>
        </div>

      </div>
    </footer>
  );
}
