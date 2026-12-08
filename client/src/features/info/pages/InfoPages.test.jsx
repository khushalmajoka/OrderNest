import { cleanup, link, query, render, submit, text, type } from "../../../testing/dom";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import toast from "react-hot-toast";
import AboutPage from "./AboutPage";
import ContactPage from "./ContactPage";
import NotFoundPage from "./NotFoundPage";
import PrivacyPage from "./PrivacyPage";
import TermsPage from "./TermsPage";

jest.mock("axios", () => ({ post: jest.fn() }));
jest.mock("react-hot-toast", () => ({ error: jest.fn() }));

const open = (page, state) => render(<MemoryRouter initialEntries={[{ pathname: "/x", state }]}>{page}</MemoryRouter>);
const fill = async () => {
  await type(query("#c-type"), "bug");
  await type(query("#c-name"), "Asha");
  await type(query("#c-email"), "asha@example.invalid");
  await type(query("#c-message"), "The page does not open.");
  await type(query("[aria-hidden='true'] input"), "");
};

beforeEach(() => jest.clearAllMocks());
afterEach(cleanup);

test.each([
  [AboutPage, "About OrderNest"],
  [PrivacyPage, "Privacy Policy"],
  [TermsPage, "Terms of Use"],
  [NotFoundPage, "Page not found"],
])("a public page has its title and the footer links", async (Page, title) => {
  await open(<Page />);
  expect(query("h1").textContent).toBe(title);
  expect(link("Contact")).toBeTruthy();
});

test("sends a message and offers the way back to the shop page", async () => {
  axios.post.mockResolvedValue({});
  await open(<ContactPage />, { from: "/shop/help", shopName: "Test Shop" });
  await fill();
  await submit(query("form"));
  expect(axios.post.mock.calls[0][1]).toMatchObject({ type: "bug", name: "Asha", page: "/shop/help", shopName: "Test Shop", website: "" });
  expect(text()).toContain("Your message was sent.");
  expect(link("Go back").getAttribute("href")).toBe("/shop/help");
});

test("a message that cannot be sent keeps the form", async () => {
  axios.post.mockRejectedValue({ response: { data: { error: "Too many messages." } } });
  await open(<ContactPage />);
  await fill();
  await submit(query("form"));
  expect(toast.error).toHaveBeenCalledWith("Too many messages.");
  expect(query("form")).toBeTruthy();
});
