import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';
import { LAB_DESCRIPTION, isPublicationPost, newestFirst, postUrl, PUBLICATION_ORIGIN } from '../../../src/lib/publication';

export async function GET() {
  const posts = (await getCollection('writing', ({ data }) => !data.draft)).filter(isPublicationPost).sort(newestFirst);
  return rss({
    title: 'Immortal Machine — Writing',
    description: LAB_DESCRIPTION,
    site: PUBLICATION_ORIGIN,
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.date,
      link: postUrl(post, 'publication'),
      categories: post.data.categories,
    })),
    customData: '<language>en-gb</language>',
  });
}
