"use client";

/**
 * Reuses the floating "Submit your requirements" slide-in that already ships on
 * the directory and maid profile pages: clicking the trigger below opens the
 * same `AgencyEnquiryWidget` panel.
 */
export function OpenRequirementsButton({
  className,
}: {
  className?: string;
}) {
  return (
    <button
      type="button"
      className={className}
      onClick={() =>
        document
          .querySelector<HTMLElement>(".fm-agency-mobile-cta, .fm-agency-contact-tab")
          ?.click()
      }
    >
      Send your requirements
    </button>
  );
}