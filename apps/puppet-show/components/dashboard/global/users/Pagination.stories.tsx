import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent } from "storybook/test";
import { Pagination } from "./Pagination";

const meta = {
  title: "Dashboard/Global/Pagination",
  component: Pagination,
  parameters: { layout: "padded" },
  args: { page: 2, pageSize: 25, total: 132, busy: false, onPageChange: fn() },
} satisfies Meta<typeof Pagination>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A middle page: the range and both directions. */
export const MiddlePage: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText("26–50 de 132 · página 2 de 6")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Próxima" }));
    await expect(args.onPageChange).toHaveBeenCalledWith(3);
    await userEvent.click(canvas.getByRole("button", { name: "Anterior" }));
    await expect(args.onPageChange).toHaveBeenCalledWith(1);
  },
};

/** The first page can't go back; the last can't go forward and shows a partial range. */
export const Edges: Story = {
  args: { page: 6 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("126–132 de 132 · página 6 de 6")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Próxima" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Anterior" })).toBeEnabled();
  },
};

/** Nothing matched: one empty page, no way to move. */
export const Empty: Story = {
  args: { page: 1, total: 0 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("0–0 de 0 · página 1 de 1")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Anterior" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Próxima" })).toBeDisabled();
  },
};

/** While a page loads both buttons wait. */
export const Loading: Story = {
  args: { busy: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Anterior" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Próxima" })).toBeDisabled();
  },
};
