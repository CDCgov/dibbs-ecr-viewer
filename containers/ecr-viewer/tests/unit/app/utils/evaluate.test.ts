import { Bundle, Observation, Patient, Resource } from "fhir/r4";
import fhirpath_r4_model from "fhirpath/fhir-context/r4";

import BundleMiscNotes from "../../../../../../test-data/fhir/BundleMiscNotes.json";
import BundlePatient from "../../../../../../test-data/fhir/BundlePatient.json";
import {
  evaluateAll,
  evaluateAllAndCheck,
  evaluateAllReferences,
  evaluateOne,
  evaluateOneReference,
  evaluateReference,
  evaluateValue,
} from "@/app/utils/evaluate";
import fhirPathMappings from "@/app/utils/evaluate/fhir-paths";
import {
  FhirIndex,
  getFhirIndex,
  getResourcesByType,
} from "@/app/view-data/services/fhirResourcesIndexService";

describe("evaluate", () => {
  let fhirPathEvaluateSpy: jest.SpyInstance;

  beforeEach(() => {
    fhirPathEvaluateSpy = jest.spyOn(require("fhirpath"), "evaluate");
  });

  afterEach(() => {
    jest.clearAllMocks();
    fhirPathEvaluateSpy.mockRestore();
  });

  it("fhirpath should be called 1 time when 1 call is made ", () => {
    evaluateAllAndCheck<string>({ id: "1234" }, "id", "string");

    expect(fhirPathEvaluateSpy).toHaveBeenCalledExactlyOnceWith(
      { id: "1234" },
      "id",
      undefined,
      fhirpath_r4_model,
    );
  });
  it("should call fhirpath.evaluate 1 time when the same call is made 2 times", () => {
    const resource = { id: "2345" };

    evaluateAllAndCheck<string>(resource, "id", "string");
    evaluateAllAndCheck<string>(resource, "id", "string");

    expect(fhirPathEvaluateSpy).toHaveBeenCalledExactlyOnceWith(
      resource,
      "id",
      undefined,
      fhirpath_r4_model,
    );
  });
  it("should call fhirpath.evaluate 2 time when the context is different", () => {
    const resource = { id: "%id" };

    evaluateAllAndCheck<string>(resource, "id", "string", { id: 1 });
    evaluateAllAndCheck<string>(resource, "id", "string", { id: 2 });

    expect(fhirPathEvaluateSpy).toHaveBeenCalledTimes(2);
    expect(fhirPathEvaluateSpy).toHaveBeenNthCalledWith(
      1,
      resource,
      "id",
      { id: 1 },
      fhirpath_r4_model,
    );
    expect(fhirPathEvaluateSpy).toHaveBeenNthCalledWith(
      2,
      resource,
      "id",
      { id: 2 },
      fhirpath_r4_model,
    );
  });

  it("should reuse an evaluation for the same bundle instance", () => {
    const bundle: Bundle = {
      resourceType: "Bundle",
      type: "document",
      entry: [{ fullUrl: "test/123" }],
    };

    evaluateAll(bundle, fhirPathMappings.careTeamParticipantPeriod);
    evaluateAll(bundle, fhirPathMappings.careTeamParticipantPeriod);

    expect(fhirPathEvaluateSpy).toHaveBeenCalledExactlyOnceWith(
      bundle,
      "period.text",
      undefined,
      fhirpath_r4_model,
    );
  });

  it("should evaluate distinct resources that share an ID separately", () => {
    const preliminary = {
      id: "same-id",
      resourceType: "Observation",
      status: "preliminary",
    } as Observation;
    const final = {
      id: "same-id",
      resourceType: "Observation",
      status: "final",
    } as Observation;

    expect(
      evaluateAllAndCheck<string>(preliminary, "status", "string"),
    ).toEqual(["preliminary"]);
    expect(evaluateAllAndCheck<string>(final, "status", "string")).toEqual([
      "final",
    ]);
    expect(fhirPathEvaluateSpy).toHaveBeenCalledTimes(2);
  });

  describe("evaluateOne", () => {
    it("should return undefined if no result", () => {
      const res = evaluateOne({}, fhirPathMappings.observationOrganismMethod);
      expect(res).toBeUndefined();
    });

    it("should return value if one result", () => {
      const res = evaluateOne(
        {
          resourceType: "Procedure",
          reasonCode: [
            {
              text: "first",
            },
          ],
        } as Resource,
        fhirPathMappings.procedureReason,
      );
      expect(res).toEqual("first");
    });

    it("should return first value and log error if multiple results", () => {
      jest.spyOn(console, "error").mockImplementation((msg) => {
        expect(msg).toContain("Expected one result, but got 2.");
      });

      const res = evaluateOne(
        {
          resourceType: "Procedure",
          reasonCode: [
            {
              text: "first",
            },
            {
              text: "second",
            },
          ],
        } as Resource,
        fhirPathMappings.procedureReason,
      );
      expect(res).toEqual("first");
    });
  });
});

describe("evaluate value", () => {
  it("should provide the string in the case of valueString", () => {
    const actual = evaluateValue(
      { resourceType: "Observation", valueString: "abc" } as any,
      "value",
    );

    expect(actual).toEqual("abc");
  });
  it("should provide the string in the case of valueCodeableConcept", () => {
    const actual = evaluateValue(
      {
        resourceType: "Observation",
        valueCodeableConcept: {
          coding: [
            {
              display: "Negative",
              code: "N",
            },
          ],
        },
      } as any,
      "value",
    );

    expect(actual).toEqual("Negative");
  });
  it("should provide the string in the case of valueCoding", () => {
    const actual = evaluateValue(
      {
        resourceType: "Extension",
        valueCoding: {
          display: "Negative",
          code: "N",
        },
      } as any,
      "value",
    );

    expect(actual).toEqual("Negative");
  });
  it("should provide the string in the case of valueBoolean", () => {
    const actual = evaluateValue(
      {
        resourceType: "Extension",
        valueBoolean: true,
      } as any,
      "value",
    );

    expect(actual).toEqual("true");
  });
  it("should provide the code as a fallback in the case of valueCodeableConcept", () => {
    const actual = evaluateValue(
      {
        resourceType: "Observation",
        valueCodeableConcept: {
          coding: [
            {
              code: "N",
            },
          ],
        },
      } as any,
      "value",
    );

    expect(actual).toEqual("N");
  });
  it("should provide the code as a fallback in the case of valueCoding", () => {
    const actual = evaluateValue(
      {
        resourceType: "Extension",
        valueCoding: {
          code: "N",
        },
      } as any,
      "value",
    );

    expect(actual).toEqual("N");
  });
  it("should provide the formatted date in the case of a valueDateTime", () => {
    const actual = evaluateValue(
      {
        resourceType: "Observation",
        valueDateTime: "2017-05-22",
      } as any,
      "value",
    );

    expect(actual).toEqual("05/22/2017");
  });
  it("should provide the formatted date and time in the case of a valueDateTime", () => {
    const actual = evaluateValue(
      {
        resourceType: "Observation",
        valueDateTime: "2017-10-01T10:15:00",
      } as any,
      "value",
    );

    expect(actual).toEqual("10/01/2017 10:15\u00A0AM");
  });
  it("should provide the formatted date in the case of a valueDateTime and invalid date", () => {
    const actual = evaluateValue(
      {
        resourceType: "Observation",
        valueDateTime: "2017-02-31",
      } as any,
      "value",
    );

    expect(actual).toEqual("03/03/2017");
  });
  it("should provide the original string in the case of a valueDateTime and not a date but a string", () => {
    const actual = evaluateValue(
      {
        resourceType: "Observation",
        valueDateTime: "this is not a date but there is a number 10.1",
      } as any,
      "value",
    );

    expect(actual).toEqual("this is not a date but there is a number 10.1");
  });
  it("should provide the original string in the case of a valueDateTime and not a date but a number", () => {
    const actual = evaluateValue(
      {
        resourceType: "Observation",
        valueDateTime: "0",
      } as any,
      "value",
    );

    expect(actual).toEqual("0");
  });
  describe("Quantity", () => {
    it("should provide the value and string unit with a space in between", () => {
      const actual = evaluateValue(
        {
          resourceType: "Observation",
          valueQuantity: { value: 1, unit: "ft" },
        } as any,
        "value",
      );

      expect(actual).toEqual("1 ft");
    });
    it("should provide the value and symbol unit", () => {
      const actual = evaluateValue(
        {
          resourceType: "Observation",
          valueQuantity: { value: 1, unit: "%" },
        } as any,
        "value",
      );

      expect(actual).toEqual("1%");
    });

    it("should map the unit if set in UNIT_MAP", () => {
      const actual = evaluateValue(
        {
          resourceType: "Observation",
          valueQuantity: { value: 1, unit: "[in_i]" },
        } as any,
        "value",
      );

      expect(actual).toEqual("1 in");
    });
  });
  describe("TimeX", () => {
    it("should provide the formatted date time if date/time returned", () => {
      const actual = evaluateValue(
        {
          resourceType: "Observation",
          effectiveDateTime: "20201010",
        } as any,
        { path: "effective", type: "TimeX", name: "dateTime" },
      );

      expect(actual).toEqual("10/10/2020");
    });
    it("should provide the formatted start/end if period returned", () => {
      const actual = evaluateValue(
        {
          resourceType: "Observation",
          effectivePeriod: { start: "20201010" },
        } as any,
        { path: "effective", type: "TimeX", name: "dateTime" },
      );

      expect(actual).toEqual("Start: 10/10/2020");
    });
  });
});

describe("Evaluate Reference", () => {
  const patient: Patient = { resourceType: "Patient", id: "1" };
  const makeBundle = (resources: Resource[] = [patient]): Bundle => ({
    resourceType: "Bundle",
    type: "collection",
    entry: resources.map((resource) => ({ resource })),
  });

  it("resolves unique references without evaluating FHIRPath", () => {
    const spy = jest.spyOn(require("fhirpath"), "evaluate");
    try {
      const otherPatient: Patient = { resourceType: "Patient", id: "2" };
      const bundle = makeBundle([patient, otherPatient]);
      const fhirIndex = getFhirIndex(bundle);

      expect(evaluateReference(fhirIndex, "Patient/1")).toBe(patient);
      expect(evaluateReference(fhirIndex, { reference: "Patient/2" })).toBe(
        otherPatient,
      );
      expect(evaluateReference(fhirIndex, "Patient/1")).toBe(patient);
      expect(evaluateReference(fhirIndex, "Patient/missing")).toBeUndefined();
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("keeps resources with the same ID in different bundles separate", () => {
    const otherPatient: Patient = { ...patient, active: false };
    expect(evaluateReference(getFhirIndex(makeBundle()), "Patient/1")).toBe(
      patient,
    );
    expect(
      evaluateReference(getFhirIndex(makeBundle([otherPatient])), "Patient/1"),
    ).toBe(otherPatient);
  });

  it("evaluates and resolves new entries in a later version of the same bundle", () => {
    const firstEntry = {
      fullUrl: "https://example.org/Patient/1",
      resource: patient,
    };
    const original: Bundle = {
      resourceType: "Bundle",
      type: "collection",
      id: "report",
      entry: [firstEntry],
    };
    const otherPatient: Patient = { resourceType: "Patient", id: "2" };
    const updated = {
      ...original,
      entry: [firstEntry, { resource: otherPatient }],
    };

    const patientIds = (bundle: Bundle) =>
      evaluateAllAndCheck<string>(
        bundle,
        "entry.resource.Patient.id",
        "string",
      );
    expect(patientIds(original)).toEqual(["1"]);
    expect(
      evaluateReference(getFhirIndex(original), "Patient/2"),
    ).toBeUndefined();
    expect(patientIds(updated)).toEqual(["1", "2"]);
    expect(evaluateReference(getFhirIndex(updated), "Patient/2")).toBe(
      otherPatient,
    );
  });

  it("logs duplicates during indexing and resolves the first match without FHIRPath", () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const evaluateSpy = jest.spyOn(require("fhirpath"), "evaluate");
    try {
      const duplicate: Patient = { ...patient, active: false };
      const unique: Patient = { resourceType: "Patient", id: "2" };
      const fhirIndex = getFhirIndex(makeBundle([patient, duplicate, unique]));
      expect(spy).toHaveBeenCalledWith(
        "Multiple resources exist with type Patient and ID 1.",
      );
      expect(getResourcesByType(fhirIndex, "Patient")).toHaveLength(3);
      expect(evaluateReference(fhirIndex, "Patient/2")).toBe(unique);
      expect(evaluateReference(fhirIndex, "Patient/missing")).toBeUndefined();
      expect(evaluateReference(fhirIndex, "Patient/1")).toBe(patient);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(evaluateSpy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      evaluateSpy.mockRestore();
    }
  });

  it("supports the single and multiple reference helpers", () => {
    const linkedPatient: Patient = { resourceType: "Patient", id: "2" };
    const referringPatient: Patient = {
      ...patient,
      link: [
        { other: { reference: "Patient/2" }, type: "seealso" },
        { other: { reference: "Patient/missing" }, type: "seealso" },
      ],
    };
    const bundle = makeBundle([referringPatient, linkedPatient]);
    const path = {
      ...fhirPathMappings.compositionAuthorRefs,
      path: "entry.resource.Patient.link.other",
    };

    expect(evaluateAllReferences(bundle, getFhirIndex(bundle), path)).toEqual([
      linkedPatient,
    ]);
    expect(
      evaluateOneReference(bundle, getFhirIndex(bundle), {
        ...path,
        path: `${path.path}.first()`,
      }),
    ).toBe(linkedPatient);
    // The reference source can also be a resource or an array; resolution uses
    // the explicit bundle index regardless of where the references originate.
    const resourcePath = { ...path, path: "link.other" };
    expect(
      evaluateAllReferences(
        [referringPatient],
        getFhirIndex(bundle),
        resourcePath,
      ),
    ).toEqual([linkedPatient]);
    expect(
      evaluateOneReference(
        referringPatient,
        getFhirIndex(bundle),
        {
          ...resourcePath,
          path: "link.other.where(reference = %ref)",
        },
        { ref: "Patient/2" },
      ),
    ).toBe(linkedPatient);
  });

  it.each([
    undefined,
    {},
    "",
    "Patient",
    "Patient/",
    "/1",
    "Patient/missing",
    "Observation/1",
    "Patient/toString",
  ])(
    "returns undefined for an absent reference or resource: %p",
    (reference) => {
      expect(
        evaluateReference(getFhirIndex(makeBundle()), reference),
      ).toBeUndefined();
    },
  );

  it("should return undefined if resource not found", () => {
    const actual = evaluateReference<Observation>(
      getFhirIndex(BundleMiscNotes as unknown as Bundle),
      "Observation/1234",
    );

    expect(actual).toBeUndefined();
  });
  it("should return the resource if the resource is available", () => {
    const actual = evaluateReference<Patient>(
      getFhirIndex(BundlePatient as unknown as Bundle),
      "Patient/99999999-4p89-4b96-b6ab-c46406839cea",
    );

    expect(actual?.id).toEqual("99999999-4p89-4b96-b6ab-c46406839cea");
    expect(actual?.resourceType).toEqual("Patient");
  });
});

describe("Evaluate Reference with supplied indexes", () => {
  const resource1 = {
    fullUrl: "urn:uuid:1",
    resource: {
      resourceType: "Observation",
      id: "1",
    },
  };
  const resource2 = {
    fullUrl: "urn:uuid:2",
    resource: {
      resourceType: "Observation",
      id: "2",
    },
  };
  const fhirIndexBundleSample: FhirIndex = {
    fhirIndexByType: {
      Observation: [resource1.resource, resource2.resource],
    },
    fhirIndexByTypeAndId: {
      Observation: {
        "1": resource1.resource,
        "2": resource2.resource,
      },
    },
  };

  it("should return undefined if resource not found", () => {
    const actual = evaluateReference<Observation>(
      fhirIndexBundleSample,
      "Observation/not-valid-id",
    );

    expect(actual).toBeUndefined();
  });
  it("should return the resource if the resource is available", () => {
    const actual = evaluateReference<Observation>(
      fhirIndexBundleSample,
      "Observation/2",
    );

    expect(actual?.id).toEqual("2");
    expect(actual?.resourceType).toEqual("Observation");
  });
  it("should error when resource is found but resourceType does not match expected resourceType", () => {
    const consoleSpy = jest
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const fhirIndexMismatch: FhirIndex = {
      fhirIndexByType: {
        Patient: [resource1.resource], // Resource 1 = Observation
      },
      fhirIndexByTypeAndId: {
        Patient: {
          "1": resource1.resource,
        },
      },
    };
    evaluateReference<Patient>(fhirIndexMismatch, "Patient/1");
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("Resource type mismatch"),
    );
    consoleSpy.mockRestore();
  });
});
