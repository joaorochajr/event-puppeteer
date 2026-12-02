import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";
import { Footer } from "./SiteFooter";

/** The site's footer, with the link to the about page. */
const meta = {
  title: "Components/Footer/Footer",
  component: Footer,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Footer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Links to `/sobre`. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Sobre o projeto" })).toHaveAttribute("href", "/sobre");
    await expect(canvas.getByText(/projeto de extensão da UEFS/)).toBeVisible();
  },
};
