export default {
  layout: "post.liquid",

  permalink: data =>
    `/fifty-words/${data.page.fileSlug}/index.html`,

  tags: ["fifty-words"]
};