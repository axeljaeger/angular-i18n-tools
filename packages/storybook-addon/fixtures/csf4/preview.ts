import { definePreview, type Preview } from "@storybook/angular-vite";
import * as angularI18nAddon from "@angular-i18n-tools/storybook-addon/preview";

// The addon defines its annotations without Storybook's internal types, so check them
// against the public framework types here.
export const csf3Preview: Preview = {
  globalTypes: angularI18nAddon.globalTypes,
  initialGlobals: angularI18nAddon.initialGlobals,
  decorators: angularI18nAddon.decorators
};

export default definePreview({
  addons: [angularI18nAddon]
});
