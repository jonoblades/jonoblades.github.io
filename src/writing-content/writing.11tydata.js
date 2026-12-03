export default {
  layout: "post.liquid",

  permalink: data =>
    `/writing/${data.page.fileSlug}/index.html`,

  tags: ["writing"]
};