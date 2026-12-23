import { Bundle, Resource } from "fhir/r4";

type ResourceType = Resource["resourceType"];
type ResourceWithType<K extends ResourceType> = Resource & { resourceType: K };

export type FhirIndexByType = {
  [K in ResourceType]?: ResourceWithType<K>[];
};

export type FhirIndexByTypeAndId = {
  [K in ResourceType]?: Record<string, ResourceWithType<K>>;
};

export interface FhirIndex {
  fhirIndexByType: FhirIndexByType;
  fhirIndexByTypeAndId: FhirIndexByTypeAndId;
  duplicateReferenceCounts?: Map<string, number>;
}

let indexCache = new WeakMap<Bundle, FhirIndex>();

/** Reset cached indexes when clearing evaluations of mutated bundles. */
export const clearFhirIndexCache = () => {
  indexCache = new WeakMap<Bundle, FhirIndex>();
};

/**
 * Builds an index of FHIR resources from a given FHIR bundle.
 * NOTE: Index should only be accessed indirectly via helper functions below.
 * Reuses the index for the same bundle object. Entries and resource IDs/types must
 * remain unchanged until the evaluation caches are cleared.
 *
 * Extracts all resources from a given FHIR bundle and organizes them into two maps:
 * 1. `fhirIndexByType` – an map of resources keyed by `resourceType` mapping to an array of all resources of that type.
 * 2. `fhirIndexByTypeAndId` – a map of resources keyed by `resourceType` and then by `id`.
 * @param fhirBundle - FHIR bundle, or undefined when no data is available.
 * @returns A `FhirIndex` object containing:
 *   - `fhirIndexByType`: FHIR resources grouped by type as arrays.
 *   - `fhirIndexByTypeAndId`: FHIR resources grouped by type and ID for fast lookup.
 * Both will return empty arrays/objects if no resources of a given type exist.
 */
export const getFhirIndex = (fhirBundle: Bundle | undefined): FhirIndex => {
  const cached = fhirBundle && indexCache.get(fhirBundle);
  if (cached) return cached;

  const fhirIndexByType: FhirIndexByType = Object.create(null);
  const fhirIndexByTypeAndId: FhirIndexByTypeAndId = Object.create(null);
  const index: FhirIndex = { fhirIndexByType, fhirIndexByTypeAndId };
  if (!fhirBundle) return index;

  fhirBundle.entry?.forEach((entry) => {
    const resource = entry.resource;
    const resourceType = resource?.resourceType;
    const resourceId = resource?.id;

    if (resourceType && resourceId) {
      // by Type (array)
      fhirIndexByType[resourceType] ??= [];
      fhirIndexByType[resourceType].push(resource);

      // by Type and ID (map)
      const resourcesById: Record<string, Resource> = (fhirIndexByTypeAndId[
        resourceType
      ] ??= Object.create(null));
      if (Object.hasOwn(resourcesById, resourceId)) {
        const reference = `${resourceType}/${resourceId}`;
        const counts = (index.duplicateReferenceCounts ??= new Map());
        counts.set(reference, (counts.get(reference) ?? 1) + 1);
      } else {
        resourcesById[resourceId] = resource;
      }
    }
  });

  indexCache.set(fhirBundle, index);
  return index;
};

/**
 * Returns array of all resources of a specific type (i.e. "Observation").
 * @template T - The expected FHIR Resource type (e.g., Observation, Patient).
 * @param fhirIndex - FHIR resources indexed by type & by ID
 * @param type - The resourceType to retrieve (e.g., "Observation").
 * @returns Array of FHIR resources of type `T`, or empty array if
 * no resources of specified type exist.
 */
export function getResourcesByType<T extends Resource>(
  fhirIndex: FhirIndex,
  type: T["resourceType"],
): T[] {
  const resourceMap = fhirIndex.fhirIndexByType[type];

  if (!resourceMap) return [];

  return resourceMap as T[];
}

/**
 * Returns a single resources of a specific type (i.e. "Patient").
 * Expects one result or none. If multiple results, will error.
 * @template T - The expected FHIR Resource type (e.g. Patient).
 * @param fhirIndex - FHIR resources indexed by type & by ID
 * @param type - The resourceType to retrieve (e.g., "Patient").
 * @returns A single FHIR resource of type `T`, or undefined if
 * no resources of specified type exist.
 * @error When multiple resources are found for the resource type
 */
export function getOneResourceByType<T extends Resource>(
  fhirIndex: FhirIndex,
  type: T["resourceType"],
): T | undefined {
  const resourceMap = fhirIndex.fhirIndexByType[type];

  if (resourceMap && resourceMap.length > 1) {
    throw new Error(
      `Expected one result of type ${type}, but got ${resourceMap.length}.`,
    );
  }

  if (!resourceMap || resourceMap.length === 0) {
    return undefined;
  }

  return resourceMap[0] as T;
}

/**
 * Returns a FHIR resource by type and ID.
 * Returns the first duplicate and logs a diagnostic when that reference is requested.
 * NOTE: should only be accessed by evaluateReference
 * @template T - The expected FHIR Resource type (e.g., Observation, Patient).
 * @param fhirIndex - FHIR resources indexed by type & by ID
 * @param type - The resourceType to retrieve (e.g., "Observation").
 * @param id - The unique identifier of the resource.
 * @returns FHIR resource of type `T` if it exists and resourceType matches `type`
 * Returns undefined if no resource exists with given ID and resourceType
 */
export function getResourceById<T extends Resource>(
  fhirIndex: FhirIndex,
  type: T["resourceType"],
  id: string,
): T | undefined {
  const count = fhirIndex.duplicateReferenceCounts?.get(`${type}/${id}`);
  if (count) {
    console.error(
      `Expected one result, but got ${count}. Reference: ${type}/${id}`,
    );
  }
  if (!Object.hasOwn(fhirIndex.fhirIndexByTypeAndId, type)) return undefined;
  const resources = fhirIndex.fhirIndexByTypeAndId[type];
  return resources && Object.hasOwn(resources, id)
    ? (resources[id] as T)
    : undefined;
}
