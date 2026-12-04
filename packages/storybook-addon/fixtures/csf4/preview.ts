import { definePreview } from "storybook/internal/csf";
import * as angularI18nAddon from "@angular-i18n-tools/storybook-addon/preview";

export default definePreview({
  addons: [angularI18nAddon]
});
