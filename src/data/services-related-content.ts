export type ServiceId =
    | 'real-estate'
    | 'property-presentation'
    | 'mortgage-finance'
    | 'property-supervision'
    | 'property-care'
    | 'property-inspection'
    | 'architecture-design'
    | 'construction-renovation'
    | 'residency-banking';

type LocaleEntries = {
    blog: string[];
    cases: string[];
    projects: string[];
};

type ServiceContentMapping = {
    plannedReferences: string[];
    ru: LocaleEntries;
    en: LocaleEntries;
};

export const serviceRelatedContent = {
    'real-estate': { plannedReferences: ['B05'], ru: { blog: [], cases: [], projects: [] }, en: { blog: [], cases: [], projects: [] } },
    'property-presentation': { plannedReferences: ['B09'], ru: { blog: [], cases: [], projects: [] }, en: { blog: [], cases: [], projects: [] } },
    'mortgage-finance': { plannedReferences: ['B02'], ru: { blog: [], cases: [], projects: [] }, en: { blog: [], cases: [], projects: [] } },
    'property-supervision': { plannedReferences: ['B03', 'C02', 'C04'], ru: { blog: [], cases: [], projects: [] }, en: { blog: [], cases: [], projects: [] } },
    'property-care': { plannedReferences: ['B07', 'C02'], ru: { blog: [], cases: [], projects: [] }, en: { blog: [], cases: [], projects: [] } },
    'property-inspection': { plannedReferences: ['B01', 'C03'], ru: { blog: [], cases: [], projects: [] }, en: { blog: [], cases: [], projects: [] } },
    'architecture-design': { plannedReferences: ['B06', 'P01'], ru: { blog: [], cases: [], projects: [] }, en: { blog: [], cases: [], projects: [] } },
    'construction-renovation': { plannedReferences: ['B04', 'C01'], ru: { blog: [], cases: [], projects: [] }, en: { blog: [], cases: [], projects: [] } },
    'residency-banking': { plannedReferences: ['B08'], ru: { blog: [], cases: [], projects: [] }, en: { blog: [], cases: [], projects: [] } }
} satisfies Record<ServiceId, ServiceContentMapping>;

export const serviceItemList: { id: ServiceId; name: string }[] = [
    { id: 'real-estate', name: 'Покупка, продажа и аренда недвижимости' },
    { id: 'property-presentation', name: 'Как представить архитектуру и особенности нового проекта?' },
    { id: 'mortgage-finance', name: 'Ипотека и финансирование покупки' },
    { id: 'property-supervision', name: 'Управление недвижимостью' },
    { id: 'property-care', name: 'Как поддерживать квартиру или виллу в хорошем состоянии?' },
    { id: 'property-inspection', name: 'Техническая инспекция и приёмка недвижимости' },
    { id: 'architecture-design', name: 'Архитектура, строительство и ремонт' },
    { id: 'construction-renovation', name: 'Как организовать строительство или ремонт, находясь в другой стране?' },
    { id: 'residency-banking', name: 'Резидентство и банковские вопросы' }
];
