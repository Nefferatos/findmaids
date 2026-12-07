// Demo data for display-only mode
// Provides sample data when database connection is not available

export const mockAgencies = [
  {
    id: "demo-agency-1",
    name: "Tech Solutions Singapore",
    slug: "tech-solutions-singapore",
    email: "contact@techsolutions.com.sg",
    phone: "+65 6123 4567",
    city: "Singapore",
    address: "10 Anson Road, #20-01, International Plaza, Singapore 079903",
    website: "https://techsolutions.com.sg",
    description:
      "Full-service technology recruitment agency specializing in IT professionals for Singapore's dynamic tech sector.",
    categories: ["IT", "Software", "Engineering", "Consulting"],
    benefits: ["Health Insurance", "Professional Development", "Flexible Work"],
    reviewCount: 47,
    rating: 4.8,
    verified: true,
    createdAt: new Date("2024-01-15"),
  },
  {
    id: "demo-agency-2",
    name: "GreenCare Services",
    slug: "greencare-services",
    email: "hello@greencare.com.sg",
    phone: "+65 6234 5678",
    city: "Singapore",
    address: "150 Robinson Road, #12-01, UOB Plaza One, Singapore 068916",
    website: "https://greencare.com.sg",
    description:
      "Exclusive bilingual (English & Mandarin) placement agency for healthcare and social care professionals across Singapore.",
    categories: ["Healthcare", "Caregiving", "Nursing", "Social Work"],
    benefits: [
      "Transportation Allowance",
      "Flexible Scheduling",
      "24/7 Support",
    ],
    reviewCount: 32,
    rating: 4.9,
    verified: true,
    createdAt: new Date("2024-02-20"),
  },
  {
    id: "demo-agency-3",
    slug: "travel-agents-united",
    name: "Travel Agents United",
    email: "info@tau.com.sg",
    phone: "+65 6345 6789",
    city: "Singapore",
    address: "80 Robinson Road, #10-01, PLQ1, Singapore 068898",
    website: "https://tau.com.sg",
    description:
      "Premier travel agency offering comprehensive service for tourists, migrants, and business travelers in Singapore.",
    categories: ["Hospitality", "Leisure", "Tourism", "Airport Transfer"],
    benefits: [
      "Priority Customer Service",
      "Loyalty Program",
      "Corporate Packages",
    ],
    reviewCount: 156,
    rating: 4.7,
    verified: true,
    createdAt: new Date("2024-03-10"),
  },
];

export const mockLeads = [
  {
    id: "lead-1001",
    agencyId: "demo-agency-1",
    name: "John Tan",
    email: "john.tan@example.com",
    phone: "+65 9123 4567",
    message:
      "I'm looking for a software developer with 5+ years of React experience for our client's e-commerce platform.",
    status: "NEW",
    source: "Website Inquiry",
    createdAt: new Date("2024-11-01"),
  },
  {
    id: "lead-1002",
    agencyId: "demo-agency-2",
    name: "Maria Tan",
    email: "maria.tan@healthcare.sg",
    phone: "+65 9234 5678",
    message:
      "Need 2 nurses for temporary assignment in a private hospital in Singapore.",
    status: "CONTACTED",
    source: "Referral",
    createdAt: new Date("2024-11-02"),
  },
  {
    id: "lead-1003",
    agencyId: "demo-agency-3",
    name: "David Lim",
    email: "david.lim@travel.com",
    phone: "+65 9345 6789",
    message:
      "Searching for English-speaking tour guide for group of 10 tourists visiting in December.",
    status: "QUALIFIED",
    source: "Enquiry Form",
    createdAt: new Date("2024-11-03"),
  },
];
