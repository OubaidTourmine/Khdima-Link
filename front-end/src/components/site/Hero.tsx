import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';

export function Hero() {
  return (
    <section className="relative w-full bg-surface px-4 py-6 sm:px-8 sm:py-10 md:px-12 lg:px-16">

      {/* Main container */}
      <div className="mx-auto max-w-[1440px] 2xl:max-w-[1600px]">

        {/* Hero background image */}
        <div
          className="relative flex min-h-[540px] w-full items-center overflow-hidden rounded-3xl bg-[#171b2b] shadow-xl lg:min-h-[620px] 2xl:min-h-[680px]"
          style={{
            backgroundImage: "url('/hero.png')",
            backgroundSize: 'cover',
            backgroundPosition: 'right center'
          }}
        >

          {/* Dark layer over the image */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#111422]/95 via-[#111422]/75 to-transparent"></div>

          {/* Hero content */}
          <div className="relative z-10 flex w-full max-w-2xl flex-col items-start gap-6 px-6 py-16 text-left sm:px-12 lg:px-16">

            {/* Main title */}
            <h1 className="select-none text-[42px] font-extrabold leading-[1.1] tracking-[-0.035em] text-white sm:text-[54px] lg:text-[64px] 2xl:text-[72px]">
              Job That Match You, Not Other Way Around
            </h1>

            {/* Description */}
            <p className="max-w-lg font-body-lg text-[17px] leading-relaxed text-white/80 sm:text-[19px] 2xl:max-w-xl 2xl:text-[21px]">
              Job matches, alerts, and easy applications to get hired faster.
            </p>

            {/* Find Job button */}
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Button
                href="#find-jobs"
                className="gap-2 px-8 py-3.5 rounded-full font-label-lg text-[15px] font-bold text-[#171b2b] bg-[#ece89d] hover:bg-[#eae69b] shadow-[0_4px_20px_rgba(236,232,157,0.35)] hover:-translate-y-0.5 active:translate-y-0"
              >
                <span>Find Job</span>

                <Icon
                  name="arrow_forward"
                  className="text-[19px] font-bold" 
                />
              </Button>
            </div>

          </div>
        </div>
      </div>
    </section>
  );
}
