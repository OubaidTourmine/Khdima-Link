
import { useRef } from 'react';
import { CarouselButton } from '../ui/CarouselButton';
import { CategoryCard, type CategoryCardProps } from '../ui/CategoryCard';

type CategoryCarouselProps = {
  categories: CategoryCardProps[];
};

export function CategoryCarousel({ categories }: CategoryCarouselProps) {

  // Reference to the cards container
  const listRef = useRef<HTMLDivElement>(null);

  // Move cards to the left
  function scrollLeft() {
    if (listRef.current) {
      listRef.current.scrollBy({
        left: -320,
        behavior: 'smooth'
      });
    }
  }

  // Move cards to the right
  function scrollRight() {
    if (listRef.current) {
      listRef.current.scrollBy({
        left: 320,
        behavior: 'smooth'
      });
    }
  }

  return (
    <div className="relative w-full">

      {/* Previous button */}
      <CarouselButton
        direction="previous"
        onClick={scrollLeft}
      />

      {/* Categories list */}
      <div
        ref={listRef}
        className="flex select-none gap-5 overflow-x-auto scroll-smooth px-1 pb-4 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >

        {/* Display all categories */}
        {categories.map(function(category) {
          return (
            <CategoryCard
              key={category.title}
              {...category}
            />
          );
        })}

      </div>

      {/* Next button */}
      <CarouselButton
        direction="next"
        onClick={scrollRight}
      />

    </div>
  );
}
