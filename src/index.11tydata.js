export default {
  eleventyComputed: {
    title: data => data.homePage.title,
    heading: data => data.homePage.heading,
    description: data => data.homePage.description,
    subtitle: data => data.homePage.subtitle,
    page_id: data => data.homePage.page_id,
    og_type: data => data.homePage.og_type,
    tags: data => data.homePage.tags,
    tags_label: data => data.homePage.tags_label
  }
};
