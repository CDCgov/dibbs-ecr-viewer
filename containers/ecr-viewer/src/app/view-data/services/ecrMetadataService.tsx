import { Bundle, Observation, Organization } from "fhir/r4";

import { formatDateTimeDisplay } from "@/app/services/dateTimeDisplay";
import {
  formatAddress,
  formatContactPoint,
  formatName,
} from "@/app/services/formatService";
import {
  CompleteData,
  noData,
  evaluateData,
  RenderableNode,
} from "@/app/utils/data-utils";
import {
  eicrProcessingReasonMap,
  ersdWarningSuggestedSolutionsMap,
} from "@/app/utils/eicr-processing-utils";
import {
  evaluateAll,
  evaluateOne,
  evaluateReference,
  evaluateValue,
} from "@/app/utils/evaluate";
import fhirPathMappings from "@/app/utils/evaluate/fhir-paths";
import { DisplayDataProps } from "@/app/view-data/components/DataDisplay";
import EvaluateTable, {
  ColumnInfoInput,
} from "@/app/view-data/components/EvaluateTable";

import { evaluatePractitionerRoleReference } from "./encounterInfoService";
import { getFhirIndex } from "./fhirResourcesIndexService";
import { evaluateRRInfo, ReportableConditions } from "./reportabilityService";

interface EcrMetadata {
  eicrDetails: CompleteData;
  ecrCustodianDetails: CompleteData;
  rrConditions: ReportableConditions;
  eicrAuthorDetails: CompleteData[];
  eRSDProcessingInfo: ERSDInfo | undefined;
}

export interface ERSDInfo {
  success: boolean;
  eRSDWarning?: ERSDWarning;
}

export interface ERSDWarning {
  warning: string;
  versionUsed?: RenderableNode;
  versionExpected?: RenderableNode;
  suggestedSolution?: RenderableNode;
}

const unknownWarningText = "eICR processed with a warning or error (unknown)";
export const unknownWarning: ERSDInfo = {
  success: false,
  eRSDWarning: {
    warning: unknownWarningText,
    versionUsed: noData,
    versionExpected: noData,
    suggestedSolution: noData,
  },
};

/**
 * Evaluates eCR metadata from the FHIR bundle and formats it into structured data for display.
 * @param fhirBundle - The FHIR bundle containing eCR metadata.
 * @returns An object containing evaluated and formatted eCR metadata.
 */
export const evaluateEcrMetadata = (fhirBundle: Bundle): EcrMetadata => {
  const fhirIndex = getFhirIndex(fhirBundle);
  const custodianRef = evaluateOne(
    fhirBundle,
    fhirPathMappings.eicrCustodianRef,
  );
  const custodian = evaluateReference<Organization>(fhirIndex, custodianRef);

  const eicrReleaseVersion = (fhirBundle: Bundle) => {
    const releaseVersionMap: Record<string, string> = {
      "2016-12-01": "R1.1 (2016-12-01)",
      "2021-01-01": "R3 (2021-01-01)",
      "2022-05-01": "R3.1 (2022-05-01)",
    };

    const releaseVersion: string = evaluateValue(
      fhirBundle,
      fhirPathMappings.eicrReleaseVersion,
    );

    return releaseVersionMap[releaseVersion] || releaseVersion;
  };

  const fhirEICRProcessingStatus = evaluateValue(
    fhirBundle,
    fhirPathMappings.eICRProcessingStatus,
  );
  const fhirEICRProcessingStatusReasonObs = evaluateOne(
    fhirBundle,
    fhirPathMappings.eICRProcessingStatusReason,
  );

  function geteRSDInfo(
    processingStatus: string | undefined,
    reasonObs: Observation | undefined,
  ): ERSDInfo | undefined {
    if (processingStatus === "RRVS19") {
      return { success: true };
    } else if (processingStatus && !reasonObs) {
      return unknownWarning;
    } else if (!processingStatus && !reasonObs) {
      return undefined;
    }

    const coding = reasonObs?.valueCodeableConcept?.coding?.[0];
    const warningCode = coding?.code ?? "";
    const warningName =
      coding?.display ||
      eicrProcessingReasonMap[warningCode] ||
      unknownWarningText;

    let versionUsed: string | undefined;
    let versionExpected: string | undefined;

    reasonObs?.component?.forEach((component) => {
      const detailVal = component.valueString;
      const detailCode = component.code?.coding?.[0]?.code;
      const detailDisplay = component.code?.coding?.[0]?.display;

      if (!detailCode) return;

      if (detailCode === "RRVS33") {
        versionExpected = detailVal;
      } else {
        versionUsed = detailDisplay
          ? `${detailDisplay}: ${detailVal}`
          : detailVal;
      }
    });
    return {
      success: false,
      eRSDWarning: {
        warning: warningName,
        versionUsed: versionUsed || noData,
        versionExpected: versionExpected || noData,
        suggestedSolution:
          ersdWarningSuggestedSolutionsMap[warningCode] || noData,
      },
    };
  }

  const eRSDProcessingInfo: ERSDInfo | undefined = geteRSDInfo(
    fhirEICRProcessingStatus,
    fhirEICRProcessingStatusReasonObs,
  );

  const eicrDetails: DisplayDataProps[] = [
    {
      title: "eICR ID",
      toolTip:
        "Unique document ID for the eICR that originates from the medical record. Different from the Document ID that NBS creates for all incoming records.",
      value: evaluateOne(fhirBundle, fhirPathMappings.eicrIdentifier),
    },
    {
      title: "Date/Time eCR Created",
      value: formatDateTimeDisplay(
        evaluateOne(fhirBundle, fhirPathMappings.dateTimeEcrCreated),
      ),
    },
    {
      title: "eICR Release Version",
      value: eicrReleaseVersion(fhirBundle),
    },
    {
      title: "EHR Information",
      fullWidthContent: true,
      value: evaluateEhrInformation(fhirBundle),
    },
  ];

  const ecrCustodianDetails: DisplayDataProps[] = [
    {
      title: "Custodian ID",
      value: custodian?.identifier?.[0]?.value,
    },
    {
      title: "Custodian Name",
      value: custodian?.name,
    },
    {
      title: "Custodian Address",
      value: formatAddress(custodian?.address?.[0]),
    },
    {
      title: "Custodian Contact",
      value: formatContactPoint(custodian?.telecom),
    },
  ];

  const eicrAuthorDetails = evaluateEcrAuthorDetails(fhirBundle);

  return {
    eicrDetails: evaluateData(eicrDetails),
    ecrCustodianDetails: evaluateData(ecrCustodianDetails),
    rrConditions: evaluateRRInfo(fhirBundle),
    eRSDProcessingInfo,
    eicrAuthorDetails: eicrAuthorDetails.map((details) =>
      evaluateData(details),
    ),
  };
};

/**
 * Builds one EHR information row per software Device in the bundle.
 * @param fhirBundle - The FHIR bundle containing EHR Device resources.
 * @returns A table of EHR manufacturer/model and software names, or undefined.
 */
const evaluateEhrInformation = (
  fhirBundle: Bundle,
): React.JSX.Element | undefined => {
  const ehrDevices = evaluateAll(
    fhirBundle,
    fhirPathMappings.ehrDevices,
  ).filter(
    ({ manufacturer, version }) =>
      manufacturer || version?.some(({ value }) => value),
  );

  if (ehrDevices.length === 0) return undefined;

  const columnInfo: ColumnInfoInput[] = [
    {
      columnName: "EHR Manufacturer Model Name",
      infoPath: "ehrManufacturerModel",
    },
    {
      columnName: "EHR Software Name",
      infoPath: "ehrSoftware",
    },
  ];

  return (
    <EvaluateTable
      resources={ehrDevices}
      columns={columnInfo}
      caption="EHR Information"
    />
  );
};

const evaluateEcrAuthorDetails = (fhirBundle: Bundle): DisplayDataProps[][] => {
  const authorRefs = evaluateAll(
    fhirBundle,
    fhirPathMappings.compositionAuthorRefs,
  );

  const authorDetails: DisplayDataProps[][] = [];
  authorRefs.forEach((ref) => {
    if (ref.reference?.includes("PractitionerRole/")) {
      const practitionerRoleRef = ref?.reference;
      const { practitioner, organization } = evaluatePractitionerRoleReference(
        fhirBundle,
        practitionerRoleRef,
      );

      authorDetails.push([
        {
          title: "Author Name",
          value: formatName(practitioner?.name?.[0]),
        },
        {
          title: "Author Address",
          value: practitioner?.address?.map((address) =>
            formatAddress(address),
          ),
        },
        {
          title: "Author Contact",
          value: formatContactPoint(practitioner?.telecom),
        },
        {
          title: "Author Facility Name",
          value: organization?.name,
        },
        {
          title: "Author Facility Address",
          value: organization?.address?.map((address) =>
            formatAddress(address),
          ),
        },
        {
          title: "Author Facility Contact",
          value: formatContactPoint(organization?.telecom),
        },
      ]);
    }
  });

  if (authorDetails.length === 0) {
    authorDetails.push([
      {
        title: "Author Name",
        value: null,
      },
      {
        title: "Author Address",
        value: null,
      },
      {
        title: "Author Contact",
        value: null,
      },
      {
        title: "Author Facility Name",
        value: null,
      },
      {
        title: "Author Facility Address",
        value: null,
      },
      {
        title: "Author Facility Contact",
        value: null,
      },
    ]);
  }

  return authorDetails;
};
