import { useQuery } from "@tanstack/react-query";
import { publicService } from "@/services/public.service";
import { STUDIO_DETAILS } from "@/lib/public.functions";

export interface SiteContactInfo {
  phone: string;
  telHref: string;
  whatsappNumber: string;
  whatsappFormatted: string;
}

export function formatPhoneHelpers(rawPhone?: string | null): SiteContactInfo {
  const phone = (rawPhone && rawPhone.trim()) || STUDIO_DETAILS.phone;
  const digits = phone.replace(/\D/g, "");
  const whatsappNumber =
    digits.length === 10 ? `91${digits}` : digits || STUDIO_DETAILS.whatsappNumber;
  const telHref = `tel:${phone.startsWith("+") ? `+${digits}` : digits.length === 10 ? `+91${digits}` : phone.replace(/\s+/g, "")}`;
  return {
    phone,
    telHref,
    whatsappNumber,
    whatsappFormatted: phone,
  };
}

export function useSiteContact(): SiteContactInfo {
  const { data } = useQuery({
    queryKey: ["public-settings"],
    queryFn: () => publicService.getSiteSettings(),
    staleTime: 30_000,
  });

  const rawPhone = data?.phone || data?.consultationPhone || data?.studio_profile?.phone;
  return formatPhoneHelpers(rawPhone);
}
