import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { SectionHeader } from '../ui/SectionHeader';
import { CategoryCarousel } from './CategoryCarousel';

const categories = [
  { icon: 'code', title: 'Development & IT', jobs: '16', description: 'Frontend, backend, web and app developer jobs.' },
  { icon: 'crisis_alert', title: 'Marketing & Sales', jobs: '8', description: 'Advertising, digital marketing and brand growth.' },
  { icon: 'palette', title: 'Design & Creative', jobs: '13', description: 'Graphic, digital, web, and product design jobs.' },
  { icon: 'headset_mic', title: 'Customer Service', jobs: '8', description: 'Customer experience and account management jobs.' },
  { icon: 'payments', title: 'Account & Finance', jobs: '14', description: 'Auditing, financial analysis and accounting jobs.' },
  { icon: 'hub', title: 'Data Science & AI', jobs: '11', description: 'Machine learning, deep learning and data roles.' },
  { icon: 'explore', title: 'Product Management', jobs: '7', description: 'Technical product owners and agile leaders.' },
  { icon: 'groups', title: 'HR & Operations', jobs: '5', description: 'Talent acquisition, people culture and operations.' },
];

export function Categories() {
  return (
    <section className="w-full bg-surface px-4 py-8 sm:px-8 md:px-12 lg:px-16">

      {/* Main container */}
      <div className="mx-auto flex max-w-[1440px] flex-col gap-8 2xl:max-w-[1600px] md:gap-10">

        {/* Section title and description */}
        <SectionHeader
          eyebrow="Category"
          title="Browse Category"
          description="Explore hundreds of opportunities across specialized tech, creative, and business sectors."

          action={
            <Button
              href="#find-jobs"
              className="group hidden gap-space-sm rounded-full border border-outline-variant/30 bg-[#f5f4f8] px-6 py-2.5 font-label-lg text-label-lg font-bold text-on-surface transition-all hover:bg-surface-container hover:shadow-sm md:inline-flex"
            >
              <span>More Category</span>

              <Icon
                name="arrow_forward"
                className="text-[18px] transition-transform group-hover:translate-x-1"
              />
            </Button>
          }
        />

        {/* Job categories carousel */}
        <CategoryCarousel categories={categories} />

      </div>
    </section>
  );
}

