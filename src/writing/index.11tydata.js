export default {
  eleventyComputed: {
    title: data => data.writingPage.title,
    heading: data => data.writingPage.heading,
    description: data => data.writingPage.description,
    subtitle: data => data.writingPage.subtitle,

    page_id: data => data.writingPage.page_id,
    og_type: data => data.writingPage.og_type,

    tags: data => data.writingPage.tags,
    tags_label: data => data.writingPage.tags_label,

    rsslink: data => data.writingPage.rsslink
  }
};