export default function (eleventyConfig) {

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