import { defineCollection } from 'astro:content';
import { glob, type Loader } from 'astro/loaders';
import { z } from 'astro/zod';

const writingSchema = z.object({
  title: z.string(),
  description: z.string(),
  date: z.coerce.date(),
  updated: z.coerce.date().optional(),
  author: z.string().default('Shivam Pandey'),
  categories: z.array(z.string()).default([]),
  series: z.string().optional(),
  seriesOrder: z.number().optional(),
  image: z.string().optional(),
  publication: z.literal('immortal-machine').optional(),
  restricted: z.object({
    id: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
    src: z.string().regex(/^\/restricted\/[a-z0-9-]+\.bin$/),
    digest: z.string().regex(/^[a-f0-9]{64}$/),
  }).strict().optional(),
  draft: z.boolean().default(false),
}).refine(data => !data.restricted || data.publication === 'immortal-machine', {
  message: 'Restricted writing belongs to Immortal Machine.',
  path: ['publication'],
});

export function writingCollection(site: 'personal' | 'publication') {
  const files = glob({ pattern: '**/*.{md,mdx}', base: './src/content/writing' });
  // Check the raw body as well as frontmatter, including on dev-server updates.
  const loader: Loader = {
    name: 'site-writing',
    load(context) {
      const { store } = context;
      return files.load({
        ...context,
        store: {
          ...store,
          set(entry) {
            if (entry.data.restricted) {
              if (entry.body?.trim()) {
                throw new Error(`Restricted post ${entry.id} must contain only public frontmatter. Keep its Markdown body outside the site.`);
              }
              if (site === 'personal') {
                store.delete(entry.id);
                return false;
              }
            }
            return store.set(entry);
          },
        },
      });
    },
  };
  return defineCollection({ loader, schema: writingSchema });
}

export const collections = { writing: writingCollection('personal') };
