import {
  Award, BookOpen, CakeSlice, Car, Coffee, Cookie, Croissant, Crown, CupSoda, Dumbbell, Flower2, Gem, Gift,
  GraduationCap, IceCreamCone, PawPrint, Percent, Pizza, Sandwich, Scissors, Shirt, ShoppingBag, ShoppingCart,
  Snowflake, Soup, Star, Store, Tag, Ticket, Trophy, Utensils, Wine,
} from 'lucide-react';

// Icons that businesses can pick for rewards and their logo. Stored in MongoDB by name.
export const ICONS = {
  gift: Gift, coffee: Coffee, croissant: Croissant, cake: CakeSlice, cookie: Cookie, pizza: Pizza,
  sandwich: Sandwich, soup: Soup, utensils: Utensils, drink: CupSoda, 'ice-cream': IceCreamCone, wine: Wine,
  cold: Snowflake, percent: Percent, tag: Tag, ticket: Ticket, gem: Gem, trophy: Trophy, award: Award,
  star: Star, crown: Crown, 'graduation-cap': GraduationCap, scissors: Scissors, shirt: Shirt, book: BookOpen,
  dumbbell: Dumbbell, paw: PawPrint, cart: ShoppingCart, bag: ShoppingBag, car: Car, flower: Flower2, store: Store,
};

export const ICON_NAMES = Object.keys(ICONS);

export default function Icon({ name, size = 18, ...rest }) {
  const Cmp = ICONS[name] || Gift;
  return <Cmp size={size} strokeWidth={1.8} aria-hidden="true" {...rest} />;
}

// Shared SVG gradients (referenced as url(#l360-gold) by icons anywhere on the page)
export function IconDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs>
        <linearGradient id="l360-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fef3c7" />
          <stop offset="0.45" stopColor="#facc15" />
          <stop offset="1" stopColor="#b45309" />
        </linearGradient>
      </defs>
    </svg>
  );
}
