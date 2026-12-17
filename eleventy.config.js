import { load } from "js-yaml";
import markdownIt from "markdown-it";

export default function (eleventyConfig) {  

  eleventyConfig.addDataExtension("yml,yaml", contents => {
    return load(contents);
  });
  
  const markdown = markdownIt({
    html: false,
    breaks: false,
    linkify: true
  });

  eleventyConfig.addFilter("renderMarkdown", content => {
    return markdown.render(content || "");
  });

  // Static assets
  eleventyConfig.addPassthroughCopy("src/offline.html");
  eleventyConfig.addPassthroughCopy("src/assets");
  eleventyConfig.addPassthroughCopy("src/scripts");
  eleventyConfig.addPassthroughCopy("src/styles");
  eleventyConfig.addPassthroughCopy("src/resume/*.js");
  eleventyConfig.addPassthroughCopy("src/games/**/*.js");
  eleventyConfig.addPassthroughCopy("src/games/**/*.css");
  eleventyConfig.addPassthroughCopy("src/games/data/*.json");
  eleventyConfig.addPassthroughCopy("src/site.webmanifest");
  eleventyConfig.addPassthroughCopy("src/.nojekyll");

  eleventyConfig.addPassthroughCopy("src/admin/config.yml");
  eleventyConfig.addPassthroughCopy("src/admin/admin.js");
  eleventyConfig.addPassthroughCopy("src/admin/preview.css");

  // Writing collection
  eleventyConfig.addCollection("writing", collectionApi => {
    return collectionApi
      .getFilteredByGlob("src/writing-content/**/*.{md,html}")
      .sort((a, b) => a.date - b.date);
  });

  // Fifty Words collection
  eleventyConfig.addCollection("fifty-words", collectionApi => {
    return collectionApi
      .getFilteredByGlob("src/fifty-words-content/**/*.{md,html}")
      .sort((a, b) => a.date - b.date);
  });

  // Tags collection
  eleventyConfig.addCollection("tagList", collectionApi => {
    const tags = new Set();

    collectionApi.getAll().forEach(item => {
      const itemTags = item.data.tags || [];

      for (const tag of Array.isArray(itemTags) ? itemTags : [itemTags]) {
        tags.add(tag);
      }
    });

    // Exclude internal collection identifiers
    tags.delete("all");
    tags.delete("writing");
    tags.delete("fifty-words");
    tags.delete("tagList");

    return [...tags].sort();
  });

  eleventyConfig.addCollection("tagArchives", collectionApi => {
    const archives = new Map();

    const excludedTags = new Set([
      "all",
      "writing",
      "fifty-words",
      "tagList",
      "tagArchives"
    ]);

    const documents = collectionApi.getAll();

    for (const document of documents) {
      const tags = document.data.tags || [];

      for (const tag of Array.isArray(tags) ? tags : [tags]) {
        if (excludedTags.has(tag)) {
          continue;
        }

        if (!archives.has(tag)) {
          archives.set(tag, []);
        }

        archives.get(tag).push(document);
      }
    }

    const slugify = eleventyConfig.getFilter("slugify");

    return [...archives.entries()]
      .map(([name, documents]) => ({
        name,
        url: `/tags/${slugify(name)}/`,
        count: documents.length,
        documents: documents.sort((a, b) => b.date - a.date)
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });



  eleventyConfig.addFilter("absoluteUrl", (path, base) => {
    return new URL(path, base).href;
  });

  eleventyConfig.addTemplateFormats("md");
  eleventyConfig.addTemplateFormats("html");

  return {
    dir: {
      input: "src",
      output: "_site",
      includes: "_includes",
      layouts: "_layouts",
      data: "_data"
    },

    markdownTemplateEngine: "liquid",
    htmlTemplateEngine: "liquid"
  };
}