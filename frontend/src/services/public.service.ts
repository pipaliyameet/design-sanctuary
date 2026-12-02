import { api } from "./api";
import { CaseStudyDetail, CaseCard } from "../types/api";

export interface ServiceItem {
  _id?: string;
  number?: string;
  title: string;
  slug?: string;
  shortDesc?: string;
  short_description?: string;
  fullDesc?: string;
  description?: string;
  deliverables?: string[];
  image: string;
  images?: string[];
  driveFileId?: string | null;
  link?: string;
  icon?: string;
  active?: boolean;
  sortOrder?: number;
  order?: number;
}

export interface ProcessStepItem {
  _id?: string;
  number: string;
  title: string;
  description: string;
  timeline: string;
  sortOrder?: number;
}

export interface TestimonialItem {
  _id?: string;
  clientName?: string;
  author?: string;
  project?: string;
  projectTitle?: string;
  location?: string;
  text?: string;
  quote?: string;
  role?: string;
  rating?: number;
  approved?: boolean;
  sortOrder?: number;
}

export interface MaterialItem {
  _id?: string;
  name: string;
  category: string;
  image: string;
  description: string;
  provenance: string;
  vendorName?: string | null;
  costRange?: string | null;
  projectSlug?: string | null;
  projectTitle?: string | null;
}

export const publicService = {
  async getHomeContent() {
    return api.get("/public/home");
  },

  async getHomepageMedia() {
    return api.get("/media/homepage");
  },

  async getSiteSettings() {
    return api.get("/public/settings");
  },

  async getContactSettings() {
    return api.get<{
      contact: {
        phoneNumber: string;
        countryCode: string;
        displayPhoneNumber: string;
        whatsappNumber: string;
      };
      updatedAt: string | null;
    }>("/settings/contact");
  },

  async updateContactSettings(data: {
    phoneNumber: string;
    countryCode?: string;
    whatsappNumber?: string;
  }) {
    return api.put<{
      contact: {
        phoneNumber: string;
        countryCode: string;
        displayPhoneNumber: string;
        whatsappNumber: string;
      };
      updatedAt: string;
    }>("/admin/settings/contact", data);
  },

  async listCaseStudies(params?: { category?: string }): Promise<CaseCard[]> {
    return api.get<CaseCard[]>("/public/projects", params);
  },

  async getCaseStudy(slug: string): Promise<{
    study: CaseStudyDetail;
    prev: CaseCard;
    next: CaseCard;
    related: CaseCard[];
  }> {
    return api.get(`/public/projects/${slug}`);
  },

  async listServices(): Promise<ServiceItem[]> {
    return api.get<ServiceItem[]>("/public/services");
  },

  async listProcessSteps(): Promise<ProcessStepItem[]> {
    return api.get<ProcessStepItem[]>("/public/process");
  },

  async listTestimonials(): Promise<TestimonialItem[]> {
    return api.get<TestimonialItem[]>("/public/testimonials");
  },

  async listMaterials(): Promise<MaterialItem[]> {
    return api.get<MaterialItem[]>("/public/materials");
  },

  async listJournal(): Promise<any[]> {
    return api.get("/public/journal");
  },

  async getJournalPost(slug: string): Promise<{ post: any; recent: any[] }> {
    return api.get(`/public/journal/${slug}`);
  },

  async getGallery(params?: any) {
    return api.get("/public/gallery", params);
  },

  async submitEnquiry(data: {
    name: string;
    email: string;
    phone: string;
    city?: string;
    spaceType?: string;
    scope?: string;
    budgetBand?: string;
    estimatedTimeline?: string;
    notes?: string;
  }) {
    return api.post("/public/enquiries", data);
  },
};
