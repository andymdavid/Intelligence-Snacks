import type { APIRoute } from 'astro';
import sharp from 'sharp';
import { allResponsiveImages } from '@/lib/responsive-images';

export async function getStaticPaths() {
  return (await allResponsiveImages()).flatMap(image => image.variants.map(variant => ({
    params: { image: variant.url.slice('/media/'.length) },
    props: { filePath: image.filePath, width: variant.width },
  })));
}
export const GET: APIRoute = async ({ props }) => {
  const bytes = await sharp(props.filePath).resize({ width: props.width, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': 'image/webp' } });
};
