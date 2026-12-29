import type { ImageMetadata } from 'astro';

// Only deliberately published images in this folder belong in the gallery.
const images = import.meta.glob<ImageMetadata>('/personal/*.{jpg,jpeg,png,webp,avif}', {
  eager: true,
  import: 'default',
  caseSensitive: false,
});

const filenames = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const descriptions: Record<string, string> = {
  '001.jpg': 'Shivam Pandey on a terrace overlooking wooded hills',
  '002.jpg': 'Shivam taking a drink on a sunny hillside trail',
  '003.jpg': 'A green valley between rolling hills under a bright blue sky',
  '004.jpg': 'Shivam walking through tall grass as mist rolls over the ridge',
  '005.jpg': 'Shivam on a narrow ridge above a valley filled with clouds',
  '006.jpg': 'A group selfie on a village road',
  '007.jpg': 'Four hikers taking a break on a misty hilltop',
  '008.jpg': 'Three friends smiling for a selfie on the trail',
  '009.jpg': 'Two hikers posing on a ridge under a clear blue sky',
  '010.jpg': 'Clouds spilling over the green slopes of a mountain valley',
  '011.jpg': 'Shivam with a walking stick on a trail through the hills',
  '012.jpg': 'Shivam looking down at his motorcycle beside a wooded road',
  '013.jpg': 'Shivam sitting on a black motorcycle and looking towards the trees',
  '014.jpg': 'A view past a pair of shoes towards a waterfall from a sunlit lookout',
  '015.jpg': 'A waterfall cascading down dark rocks surrounded by trees',
  '016.jpg': 'Three hikers standing on a grassy ridge beneath a bank of clouds',
  '017.jpg': 'Sunlit grass above a forested valley with blue hills in the distance',
  '018.jpg': 'Shivam smiling on his motorcycle at the edge of a forest',
};

export const photos = Object.entries(images)
  .sort(([a], [b]) => filenames.compare(b, a))
  .map(([path, image], index) => {
    const name = path.split('/').pop()!;
    return { image, name, alt: descriptions[name] ?? `Photo ${index + 1} from Shivam’s album` };
  });
