import { metadata } from '../../../shared/pages.mjs';
import { recordPage } from './analytics';

// Retain the configured public origin when navigating from a preview or a private page.
const image = document.querySelector('meta[property="og:image"]');
const origin = image ? new URL(image.content).origin : window.location.origin;

function meta(attribute, key, value) {
  let tag = document.head.querySelector('meta[' + attribute + '="' + key + '"]');
  if (!value) return tag?.remove();
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attribute, key);
    document.head.append(tag);
  }
  tag.content = value;
}

export function hasCanonicalPath(path) {
  return document.querySelector('link[rel="canonical"]')?.href === origin + path;
}

export function updateMetadata(page, match) {
  const { title, description, path } = metadata(page, match);
  const url = path && origin + path;
  document.title = title;
  meta('name', 'description', description);
  meta('name', 'robots', path ? null : 'noindex, nofollow');
  meta('property', 'og:title', title);
  meta('property', 'og:description', description);
  meta('property', 'og:url', url);
  meta('property', 'og:type', 'website');
  meta('property', 'og:site_name', 'Mahakal Premier League');
  meta('property', 'og:image', origin + '/assets/icons/mpl-512.png');
  meta('name', 'twitter:card', 'summary');
  const canonical = document.head.querySelector('link[rel="canonical"]');
  if (!path) canonical?.remove();
  else {
    const link = canonical || document.createElement('link');
    link.rel = 'canonical';
    link.href = url;
    if (!canonical) document.head.append(link);
  }
  // Wait for the actual scorecard title, then deduplicate subsequent ball updates.
  if (page.id !== 'scorecard' || match) recordPage(url, title);
}
