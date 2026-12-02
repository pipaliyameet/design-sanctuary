import { useQuery } from "@tanstack/react-query";
import { publicService } from "@/services/public.service";
import { STUDIO_DETAILS } from "@/lib/public.functions";

export interface SiteContactInfo {
  phone: string;
  countryCode: string;
  telHref: string;
  whatsappNumber: string;
  whatsappFormatted: string;
  isLoading: boolean;
}

export function formatPhoneHelpers(
  rawPhone?: string | null,
  rawWhatsapp?: string | null,
  rawCountryCode?: string | null,
  isLoading = false,
): SiteContactInfo {
  const phone = (rawPhone && rawPhone.trim()) || STUDIO_DETAILS.phone;
  const digits = phone.replace(/\D/g, "");
  const waDigits = (rawWhatsapp || "").replace(/\D/g, "");
  const whatsappNumber =
    waDigits || (digits.length === 10 ? `91${digits}` : digits || STUDIO_DETAILS.whatsappNumber);
  const telHref = `tel:${phone.startsWith("+") ? `+${digits}` : digits.length === 10 ? `+91${digits}` : phone.replace(/\s+/g, "")}`;
  return {
    phone,
    countryCode: rawCountryCode || "+91",
    telHref,
    whatsappNumber,
    whatsappFormatted: phone,
    isLoading,
  };
}

export function useSiteContact(): SiteContactInfo {
  const { data, isLoading } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => publicService.getContactSettings(),
    staleTime: 30_000,
  });

  const contact = data?.contact;
  const rawPhone = contact?.displayPhoneNumber || contact?.phoneNumber;
  return formatPhoneHelpers(rawPhone, contact?.whatsappNumber, contact?.countryCode, isLoading);
}
