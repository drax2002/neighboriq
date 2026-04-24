import { z } from 'zod';

export const AddressComponentSchema = z.object({
  long_name: z.string(),
  short_name: z.string(),
  types: z.array(z.string()),
});

export const GeocodeResultSchema = z.object({
  formatted_address: z.string(),
  place_id: z.string(),
  address_components: z.array(AddressComponentSchema),
  geometry: z.object({
    location: z.object({
      lat: z.number(),
      lng: z.number(),
    }),
  }),
});

export const GeocodeResponseSchema = z.object({
  status: z.string().optional(),
  results: z.array(GeocodeResultSchema).optional(),
});

export type AddressComponent = z.infer<typeof AddressComponentSchema>;
export type GeocodeResponse = z.infer<typeof GeocodeResponseSchema>;
