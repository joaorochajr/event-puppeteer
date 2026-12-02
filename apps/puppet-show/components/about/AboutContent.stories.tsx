import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";
import { AboutContent } from "./AboutContent";

/** The about page (`/sobre`): the extension course and the team. */
const meta = {
  title: "Components/About/AboutContent",
  component: AboutContent,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof AboutContent>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Names the course, the advisor and the team, in order, with their roles and GitHub links. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("O campus inteiro num só mural, feito por quem vive nele.");
    const features = within(canvas.getByRole("region", { name: "Como funciona" })).getAllByRole("heading", { level: 3 });
    await expect(features.map((heading) => heading.textContent)).toEqual([
      "Quem participa publica",
      "A comunidade dá o destaque",
      "Totens pelo campus",
      "Uma casa para cada organização",
      "Moderação feita por todos",
      "Inteligência artificial como guarda",
    ]);
    await expect(canvas.getByText("EXA622 - Extensão I")).toBeVisible();
    const advisors = within(canvas.getByRole("region", { name: "Orientação" })).getAllByRole("listitem");
    await expect(advisors.map((item) => item.textContent)).toEqual(["JJoão B. Rocha-JuniorProfessor orientador"]);
    const team = within(canvas.getByRole("region", { name: "Equipe" })).getAllByRole("listitem");
    await expect(team.map((item) => item.textContent)).toEqual([
      "AAlexandre CaribéDesenvolvedor",
      "BBruno GabrielSuporte",
      "DDaniel Santa RosaDesenvolvedor",
      "GGabriel RibeiroDesenvolvedor",
    ]);
    await expect(canvas.getByRole("link", { name: "GitHub de João B. Rocha-Junior" })).toHaveAttribute("href", "https://github.com/joaorochajr");
    await expect(canvas.getByRole("link", { name: "GitHub de Daniel Santa Rosa" })).toHaveAttribute("href", "https://github.com/DanielSRS");
    await expect(canvas.getByRole("link", { name: "GitHub de Alexandre Caribé" })).toHaveAttribute("href", "https://github.com/AlexandreCaribe");
    await expect(canvas.getByRole("link", { name: "GitHub de Gabriel Ribeiro" })).toHaveAttribute("href", "https://github.com/gbrelrb");
    await expect(canvas.queryByRole("link", { name: "GitHub de Bruno Gabriel" })).toBeNull();
  },
};

/** On a phone: the names and roles stack without side scroll. */
export const Phone: Story = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.ownerDocument.documentElement.scrollWidth).toBeLessThanOrEqual(canvasElement.ownerDocument.documentElement.clientWidth);
  },
};
