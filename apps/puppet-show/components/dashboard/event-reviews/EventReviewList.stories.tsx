import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent } from "storybook/test";
import type { EventReviewItem } from "@/lib/api/schemas";
import { PENDING_BANNER, BANNER_URL } from "@/components/ui/storyImages";
import { EventReviewList } from "./EventReviewList";

const FLAGGED: EventReviewItem = {
  event: {
    id: "evt-1", title: "Ganhe dinheiro rápido", description: "Mande um PIX de R$ 50 e receba R$ 500 amanhã.",
    location: "Online", creatorId: "u1", organizationId: "o1", isHidden: false, isDeleted: false,
    createdAt: "2026-11-28T15:00:00.000Z", reviewState: "in_review",
    author: { firstName: "João", lastName: "Silva", email: "joao@example.org" },
    banner: PENDING_BANNER,
    schedule: [{ eventId: "evt-1", date: "2026-12-01", startTime: "19:00" }],
    tags: [], links: [{ eventId: "evt-1", labelId: "l1", url: "https://bit.ly/xyz" }],
  },
  text: { flagged: true, notScreened: false, categories: ["golpe", "link suspeito"], reason: "Promete retorno financeiro em troca de PIX.", checkedAt: "2026-11-28T15:00:01.000Z" },
  bannerPreviewUrl: BANNER_URL,
  bannerImageState: "in_review",
};

const UNCHECKED: EventReviewItem = {
  event: { ...FLAGGED.event, id: "evt-2", title: "Sarau de poesia", description: "Leituras abertas.", banner: undefined, links: [] },
  text: { flagged: true, notScreened: true, categories: [], reason: "A IA (DeepSeek) não respondeu em 25 segundos", checkedAt: "2026-11-28T15:00:01.000Z" },
};

const meta = {
  title: "Components/Dashboard/EventReviews/EventReviewList",
  component: EventReviewList,
  parameters: { layout: "padded" },
  args: { items: [FLAGGED, UNCHECKED], busyId: null, onApprove: fn(), onReject: fn() },
  tags: ["autodocs"],
} satisfies Meta<typeof EventReviewList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What the AI suspected, the author, the links as text, and the decisions. */
export const Queue: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText("golpe")).toBeInTheDocument();
    await expect(canvas.getByText(/João Silva \(joao@example\.org\)/)).toBeInTheDocument();
    await expect(canvas.getByText("https://bit.ly/xyz")).not.toHaveAttribute("href");
    await expect(canvas.getByText(/a IA não conseguiu analisar/)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Aprovar Ganhe dinheiro rápido" }));
    await expect(args.onApprove).toHaveBeenCalledWith(FLAGGED);
  },
};

export const Empty: Story = {
  args: { items: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Nenhum evento aguardando revisão")).toBeInTheDocument();
  },
};
