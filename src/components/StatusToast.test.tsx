import { render, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import StatusToast from "@/components/StatusToast";
import { getToastNotification } from "@/lib/toast-notifications";

test("does not show a toast again on the next page", async () => {
  const firstPage = render(<StatusToast notification={getToastNotification("workout-saved")} />);
  await screen.findByText("Your manual workout was saved successfully.");
  firstPage.unmount();

  render(<StatusToast notification={getToastNotification("workout-deleted")} />);
  await screen.findByText("Your planned workout was deleted.");
  await waitFor(() => {
    expect(document.querySelectorAll("[data-sonner-toast]")).toHaveLength(1);
  });
  expect(screen.queryByText("Your manual workout was saved successfully.")).toBeNull();
});
