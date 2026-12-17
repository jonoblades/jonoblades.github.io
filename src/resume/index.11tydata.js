export default {
  eleventyComputed: {
    title: data => data.resumePage.title,
    heading: data => data.resumePage.heading,
    description: data => data.resumePage.description,
    subtitle: data => data.resumePage.subtitle,
    page_id: data => data.resumePage.page_id,
    og_type: data => data.resumePage.og_type,
    tags: data => data.resumePage.tags,
    tags_label: data => data.resumePage.tags_label
  }
};
