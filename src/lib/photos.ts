import type { ImageMetadata } from 'astro';

// Only deliberately published images in this folder belong in the gallery.
const images = import.meta.glob<ImageMetadata>('/personal/*.{jpg,jpeg,png,webp,avif}', {
  eager: true,
  import: 'default',
  caseSensitive: false,
});

const filenames = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
export const photos = Object.entries(images)
  .sort(([a], [b]) => filenames.compare(b, a))
  .map(([path, image], index) => ({
    image,
    alt: path === '/personal/001.jpg'
      ? 'Shivam Pandey on a terrace overlooking wooded hills'
      : `Photo ${index + 1} from Shivam’s album`,
    focus: path === '/personal/001.jpg' ? '50% 70%' : 'center',
  }));
