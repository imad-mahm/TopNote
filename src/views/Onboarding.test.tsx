import { expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ControlBar } from "../components/ControlBar";
import { useApp } from "../store/app";
import { backend, defaultSettings, playback } from "../test/backend";
import { Onboarding } from "./Onboarding";

const auth = (loggedIn: boolean) => ({ loggedIn, hasClientId: false, hasSpDc: false, redirectUri: "http://127.0.0.1", canStream: null });

it("a new user can start without logging in", async () => {
  const be = backend();
  useApp.setState({ settings: structuredClone(defaultSettings), auth: auth(false) });
  render(<Onboarding />);
  fireEvent.click(screen.getByText("Start"));
  await waitFor(() => expect(be.of("set_settings")[0].args.patch).toEqual({ onboarded: true, clientId: "" }));
});

it("the login steps lead back to starting without one", () => {
  backend();
  useApp.setState({ settings: structuredClone(defaultSettings), auth: auth(false) });
  render(<Onboarding />);
  fireEvent.click(screen.getByText("Log in to Spotify…"));
  expect(screen.getByPlaceholderText("Client ID")).toBeTruthy();
  fireEvent.click(screen.getByText("Use TopNote without logging in"));
  expect(screen.getByText("Start")).toBeTruthy();
});

it("without a login the bar has no like or queue button", () => {
  Object.assign(window, { innerWidth: 900, innerHeight: 500 });
  backend();
  const state = { settings: structuredClone(defaultSettings), playback: playback({ source: "smtc", supportsVolume: false }), pending: {} };
  useApp.setState({ ...state, auth: auth(true) });
  const { unmount } = render(<ControlBar onMenu={() => {}} />);
  expect(screen.queryByTitle("Save to Liked")).toBeTruthy();
  expect(screen.queryByTitle(/queue/)).toBeTruthy();
  unmount();
  useApp.setState({ ...state, auth: auth(false) });
  render(<ControlBar onMenu={() => {}} />);
  expect(screen.queryByTitle("Save to Liked")).toBeNull();
  expect(screen.queryByTitle(/queue/)).toBeNull();
  expect(screen.getByTitle("Next")).toBeTruthy();
});
