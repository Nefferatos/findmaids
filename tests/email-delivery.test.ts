import { afterEach, describe, expect, it } from "vitest";
import {
  emailDeliveryConfigured,
  emailDeliveryEnabled,
} from "@/lib/email";

const original = {
  appEnv: process.env.APP_ENV,
  emailDeliveryDisabled: process.env.EMAIL_DELIVERY_DISABLED,
  resendApiKey: process.env.RESEND_API_KEY,
};

afterEach(() => {
  for (const [key, value] of Object.entries(original)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("emailDeliveryEnabled / emailDeliveryConfigured", () => {
  it("keeps the test-config suppression switch working outside production", () => {
    process.env.APP_ENV = "test";
    process.env.EMAIL_DELIVERY_DISABLED = "true";
    process.env.RESEND_API_KEY = "re_test_key";

    expect(emailDeliveryEnabled()).toBe(false);
    expect(emailDeliveryConfigured()).toBe(false);
  });

  it("ignores EMAIL_DELIVERY_DISABLED on production when Resend is configured", () => {
    process.env.APP_ENV = "production";
    process.env.EMAIL_DELIVERY_DISABLED = "true";
    process.env.RESEND_API_KEY = "re_test_key";

    expect(emailDeliveryEnabled()).toBe(true);
    expect(emailDeliveryConfigured()).toBe(true);
  });

  it("still reports unconfigured on production when Resend is missing", () => {
    process.env.APP_ENV = "production";
    process.env.EMAIL_DELIVERY_DISABLED = "true";
    delete process.env.RESEND_API_KEY;

    expect(emailDeliveryEnabled()).toBe(true);
    expect(emailDeliveryConfigured()).toBe(false);
  });
});