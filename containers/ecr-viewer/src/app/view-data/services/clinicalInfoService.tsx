import { Fragment } from "react";

import classNames from "classnames";
import {
  Bundle,
  CareTeamParticipant,
  Coding,
  Condition,
  Device,
  Element,
  Immunization,
  Location,
  Medication,
  MedicationAdministration,
  MedicationRequest,
  MedicationStatement,
  Observation,
  Organization,
  Period,
  Practitioner,
  Reference,
  ServiceRequest,
} from "fhir/r4";

import { ExpandCollapseAccordion } from "@/app/components/ExpandCollapseAccordion";
import {
  formatDateTimeDisplay,
  formatStartEndDateTimeDisplay,
} from "@/app/services/dateTimeDisplay";
import {
  formatStartEndDate,
  parseDateTime,
} from "@/app/services/formatDateService";
import {
  formatAddress,
  formatAddressList,
  formatAge,
  formatCodeableConcept,
  formatContactPoint,
  formatName,
  formatQuantity,
} from "@/app/services/formatService";
import { formatTablesToJSON } from "@/app/services/htmlTableService";
import {
  evaluateData,
  noData,
  notEmpty,
  safeParse,
} from "@/app/utils/data-utils";
import {
  evaluateAll,
  evaluateAllReferences,
  evaluateOne,
  evaluateReference,
  evaluateValue,
  evaluateDisplayValue,
} from "@/app/utils/evaluate";
import fhirPathMappings, { FhirPath } from "@/app/utils/evaluate/fhir-paths";
import { makePlural, toSentenceCase } from "@/app/utils/format-utils";
import {
  AdministeredMedication,
  AdministeredMedicationTableData,
} from "@/app/view-data/components/AdministeredMedication";
import {
  DataDisplay,
  DisplayDataProps,
} from "@/app/view-data/components/DataDisplay";
import EvaluateTable, {
  ColumnInfoInput,
} from "@/app/view-data/components/EvaluateTable";
import { FieldValue } from "@/app/view-data/components/FieldValue";
import { JsonTable } from "@/app/view-data/components/JsonTable";
import { sortResourcesByDate } from "@/app/view-data/utils/fhir-data-utils";

import { calculatePatientAge, getPatient } from "./demographicsService";
import { FhirIndex, getFhirIndex } from "./fhirResourcesIndexService";

// =============================================================================
// Clinical Info (Overall)
// =============================================================================

/**
 * Evaluates clinical data from the FHIR bundle and formats it into structured data for display.
 * @param fhirBundle - The FHIR bundle containing clinical data.
 * @returns An object containing evaluated and formatted clinical data.
 * @property {DisplayDataProps[]} historyOfPresentIllness - History of present illness data.
 * @property {DisplayDataProps[]} reasonForVisitDetails - Reason for visit details.
 * @property {DisplayDataProps[]} activeProblemsDetails - Active problems details.
 * @property {DisplayDataProps[]} treatmentData - Treatment-related data.
 * @property {DisplayDataProps[]} vitalData - Vital signs data.
 * @property {DisplayDataProps[]} immunizationsDetails - Immunization details.
 */
export const evaluateClinicalData = (
  fhirBundle: Bundle,
  fhirIndex: FhirIndex,
) => {
  const historyOfPresentIllness: DisplayDataProps[] = [
    evaluateNotes(
      fhirBundle,
      fhirPathMappings.historyOfPresentIllness,
      "History of Present Illness",
    ),
  ];
  const reasonForVisitData: DisplayDataProps[] = [
    evaluateNotes(
      fhirBundle,
      fhirPathMappings.clinicalReasonForVisit,
      "Reason for Visit",
    ),
  ];

  const activeProblemsTableData: DisplayDataProps[] = [
    {
      title: "Problems List",
      value: returnProblemsTable(
        fhirBundle,
        fhirIndex,
        evaluateAll(fhirBundle, fhirPathMappings.activeProblems),
      ),
    },
  ];

  const emergencyOutbreakInfo: DisplayDataProps[] = [
    {
      title: "Emergency Outbreak Info",
      value: evaluateOutbreakInfo(fhirBundle),
    },
  ];

  const administeredMedication = evaluateAdministeredMedication(fhirBundle);

  const treatmentData: DisplayDataProps[] = [
    {
      title: "Procedures",
      fullWidthContent: true,
      value: returnProceduresTable(fhirBundle),
    },
    {
      title: "Plan of Treatment",
      fullWidthContent: true,
      value: evaluatePlanOfTreatment(fhirBundle),
    },
    {
      title: "Administered Medications",
      fullWidthContent: true,
      value: administeredMedication?.length && (
        <AdministeredMedication medicationData={administeredMedication} />
      ),
    },
    {
      title: "Medications",
      fullWidthContent: true,
      value: returnMedicationsTable(fhirBundle),
    },
    {
      title: "Care Team",
      fullWidthContent: true,
      value: returnCareTeamTable(fhirBundle),
    },
  ];

  const vitalData = [
    {
      title: "Vital Signs",
      value: returnVitalsTable(fhirBundle),
    },
  ];

  const immunizationsData: DisplayDataProps[] = [
    {
      title: "Immunization History",
      value: returnImmunizations(
        fhirBundle,
        evaluateAll(fhirBundle, fhirPathMappings.immunizations),
        "Immunization History",
      ),
    },
  ];

  return {
    historyOfPresentIllness: evaluateData(historyOfPresentIllness),
    reasonForVisitDetails: evaluateData(reasonForVisitData),
    activeProblemsDetails: evaluateData(activeProblemsTableData),
    emergencyOutbreakInfo: evaluateData(emergencyOutbreakInfo),
    treatmentData: evaluateData(treatmentData),
    vitalData: evaluateData(vitalData),
    immunizationsDetails: evaluateData(immunizationsData),
  };
};

// =============================================================================
// Clinical Info: Symptoms and Problems
// =============================================================================

/**
 * Helper to evaluate notes which can be either a string or a table.
 * Used by History of Present Illness and Reason for Visit details
 * @param fhirBundle - The FHIR bundle containing clinical data.
 * @param fhirPath - The FHIR path for the field
 * @param title - The title to appear for the field
 * @param toolTip - The tooltip to appear for the field
 * @returns data display props with the appropriate values
 */
export const evaluateNotes = (
  fhirBundle: Bundle,
  fhirPath: FhirPath<string>,
  title: string,
  toolTip?: string,
): DisplayDataProps => {
  const content = evaluateValue(fhirBundle, fhirPath);
  const tables = formatTablesToJSON(content);

  // Not a table, safe parse the string content
  if (tables.length === 0) {
    return {
      title,
      value: safeParse(content),
      toolTip,
    };
  }

  return {
    title,
    value: (
      <JsonTable
        jsonTableData={{
          resultName: title,
          tables: tables[0].tables,
        }}
        captionToolTip={toolTip}
        captionIsTitle={true}
      />
    ),
    fullWidthContent: true,
  };
};

/**
 * Generates a formatted table representing the list of problems based on the provided array of problems and mappings.
 * @param fhirBundle - The FHIR bundle containing patient information.
 * @param problemsArray - An array containing the list of Conditions.
 * @returns - A formatted table React element representing the list of problems, or undefined if the problems array is empty.
 */
export const returnProblemsTable = (
  fhirBundle: Bundle,
  fhirIndex: FhirIndex,
  problemsArray: Condition[],
): React.JSX.Element | undefined => {
  problemsArray = problemsArray.filter((entry) =>
    entry.code?.coding?.some((c: Coding) => c?.display),
  );

  if (problemsArray.length === 0) {
    return undefined;
  }

  const columnInfo: ColumnInfoInput[] = [
    {
      columnName: "Active Problem",
      infoPath: "code",
    },
    { columnName: "Status", infoPath: "activeProblemsStatus" },
    {
      columnName: "Onset Date/Time",
      infoPath: "conditionOnsetDate",
      applyToValue: formatDateTimeDisplay,
    },
    { columnName: "Onset Age", infoPath: "activeProblemsOnsetAge" },
    {
      columnName: "Comments",
      evaluateEntry: evaluateCommentNotes,
      hiddenBaseText: "comment",
    },
  ];

  const conditions: ConditionWithFormattedOnsetAge[] = problemsArray.map((pr) =>
    createFormattedCondition(pr, fhirBundle, fhirIndex),
  );

  if (conditions.length === 0) {
    return undefined;
  }

  conditions.sort(
    (a, b) =>
      parseDateTime(b.onsetDateTime ?? "").getTime() -
      parseDateTime(a.onsetDateTime ?? "").getTime(),
  );

  return (
    <EvaluateTable
      resources={conditions}
      columns={columnInfo}
      caption="Problems List"
      className="margin-y-0"
      fixed={false}
    />
  );
};

const evaluateCommentNotes = (entry: Element) => {
  const notes = evaluateAll(entry, fhirPathMappings.noteText);
  if (notes.length === 0) return "";

  return <FieldValue>{safeParse(notes.join("<br />"))}</FieldValue>;
};

type ConditionWithFormattedOnsetAge = Omit<Condition, "onsetAge"> & {
  onsetAge?: { value: string | undefined };
};

const createFormattedCondition = (
  condition: Condition,
  fhirBundle: Bundle,
  fhirIndex: FhirIndex,
): ConditionWithFormattedOnsetAge => {
  const formattedCondition: ConditionWithFormattedOnsetAge = {
    ...condition,
    onsetAge: getFormattedOnsetAge(
      condition.onsetAge,
      condition.onsetDateTime,
      fhirBundle,
      fhirIndex,
    ),
  };

  return formattedCondition;
};

const getFormattedOnsetAge = (
  onsetAge: Condition["onsetAge"],
  onsetDateTime: Condition["onsetDateTime"],
  fhirBundle: Bundle,
  fhirIndex: FhirIndex,
) => {
  const patient = getPatient(fhirIndex);

  // when an onset age value is provided in the patient data (in years) we'll use that
  if (onsetAge?.value) {
    return {
      value: `${onsetAge.value} year${makePlural(onsetAge.value)}`,
    };
  }

  if (!onsetDateTime) return undefined;

  return {
    value: formatAge(calculatePatientAge(patient, onsetDateTime)),
  };
};

const evaluateOutbreakInfo = (fhirBundle: Bundle) => {
  const outbreakInfos = evaluateAll(
    fhirBundle,
    fhirPathMappings.emergencyOutbreakInfo,
  );

  if (!outbreakInfos.length) return "";
  const entries = outbreakInfos.map((outbreakInfo, index) => {
    const lines = [];

    if (outbreakInfo.effectiveDateTime) {
      lines.push(
        <>Date/Time: {formatDateTimeDisplay(outbreakInfo.effectiveDateTime)}</>,
      );
    } else if (outbreakInfo.effectivePeriod) {
      lines.push(formatStartEndDateTimeDisplay(outbreakInfo.effectivePeriod));
    }

    // Get the first display value from the coding array
    const coding = outbreakInfo.code?.coding?.find((c) => c.display);
    if (coding?.display) {
      lines.push("Type: " + coding.display);
    }

    const value = evaluateDisplayValue(outbreakInfo, fhirPathMappings.valueX);
    if (value) {
      lines.push(<>Result: {value}</>);
    }

    if (!lines.length) return null;
    return (
      <Fragment key={outbreakInfo.id ?? index}>
        {index > 0 && "\n\n"}
        {lines.map((line, lineIndex) => (
          <Fragment key={lineIndex}>
            {lineIndex > 0 && "\n"}
            {line}
          </Fragment>
        ))}
      </Fragment>
    );
  });
  return entries.some(Boolean) ? <>{entries}</> : "";
};

// =============================================================================
// Clinical Info: Treatment Details
// =============================================================================

const evaluatePlanOfTreatment = (
  fhirBundle: Bundle,
): React.ReactNode | undefined => {
  const fhirIndex = getFhirIndex(fhirBundle);
  const plans = evaluateAll(fhirBundle, fhirPathMappings.planOfTreatment);
  const activities = [];
  const procs = [];
  const meds = [];

  for (const plan of plans) {
    if (plan.detail) {
      activities.push(plan);
    } else if (plan.reference?.reference?.startsWith("ServiceRequest/")) {
      const req = evaluateReference<ServiceRequest>(
        fhirIndex,
        plan.reference.reference,
      );
      if (req) {
        procs.push(req);
      }
    } else if (plan.reference?.reference?.startsWith("MedicationRequest/")) {
      const req = evaluateReference<MedicationRequest>(
        fhirIndex,
        plan.reference.reference,
      );
      if (req) {
        meds.push(req);
      }
    }
  }

  if (activities.length === 0 && procs.length === 0 && meds.length === 0) {
    return undefined;
  }

  return (
    <>
      {activities.length > 0 && (
        <EvaluateTable
          resources={activities}
          caption="Planned Activities & Appointments"
          columns={[
            { columnName: "Name", infoPath: "plannedActivityName" },
            { columnName: "Scheduled Time", infoPath: "plannedActivityTime" },
            { columnName: "Type", infoPath: "plannedActivityType" },
          ]}
        />
      )}
      {procs.length > 0 && (
        <EvaluateTable
          resources={procs}
          caption="Planned Procedures & Orders"
          columns={[
            { columnName: "Name", infoPath: "code" },
            {
              columnName: "Scheduled Time",
              infoPath: "occurrenceX",
            },
            { columnName: "Ordered On", infoPath: "authoredOn" },
          ]}
        />
      )}
      {meds.length > 0 && (
        <EvaluateTable
          resources={meds}
          caption="Planned Medications & Immunizations"
          columns={[
            { columnName: "Name", infoPath: "plannedMedicationName" },
            { columnName: "Ordered On", infoPath: "authoredOn" },
            { columnName: "Dosage", infoPath: "plannedMedicationDosage" },
          ]}
        />
      )}
    </>
  );
};

type ModifiedCareTeamParticipant = Omit<
  CareTeamParticipant,
  "period" | "member"
> & {
  period?: Period & { text?: string };
  member?: Reference & { name?: string };
};

/**
 * Returns a table displaying care team information.
 * @param bundle - The FHIR bundle containing care team data.
 * @returns The JSX element representing the care team table, or undefined if no care team participants are found.
 */
export const returnCareTeamTable = (
  bundle: Bundle,
): React.JSX.Element | undefined => {
  const fhirIndex = getFhirIndex(bundle);
  const careTeamParticipants = evaluateAll(
    bundle,
    fhirPathMappings.careTeamParticipants,
  );
  if (careTeamParticipants.length === 0) {
    return undefined;
  }

  const columnInfo: ColumnInfoInput[] = [
    { columnName: "Member", infoPath: "careTeamParticipantMemberName" },
    {
      columnName: "Role",
      evaluateEntry: (el) => {
        const p = el as CareTeamParticipant;

        const roleStr = p.role
          ?.map((r) => {
            return formatCodeableConcept(r);
          })
          .join("\n");

        return roleStr;
      },
    },
    {
      columnName: "Status",
      infoPath: "careTeamParticipantStatus",
      applyToValue: toSentenceCase,
    },
    { columnName: "Dates", infoPath: "careTeamParticipantPeriod" },
  ];

  const modifiedCareTeamParticipants: ModifiedCareTeamParticipant[] =
    careTeamParticipants.map((initialParticipant) => {
      const mctp: ModifiedCareTeamParticipant = {
        ...initialParticipant,
      };

      if (initialParticipant.period) {
        mctp.period = {
          ...initialParticipant.period,
          text: formatStartEndDate(initialParticipant.period),
        };
      }

      const practitioner = evaluateReference<Practitioner>(
        fhirIndex,
        initialParticipant?.member?.reference,
      );

      const practitionerNameObj = practitioner?.name?.find(
        (nameObject) => nameObject.family,
      );

      if (initialParticipant.member) {
        mctp.member = {
          ...initialParticipant.member,
          name: formatName(practitionerNameObj),
        };
      }

      return mctp;
    });

  return (
    <EvaluateTable
      resources={modifiedCareTeamParticipants}
      columns={columnInfo}
      className="margin-y-0"
      fixed={false}
    />
  );
};

/**
 * Evaluate administered medications to create AdministeredMedicationTableData
 * @param fhirBundle - The FHIR bundle containing administered medication.
 * @returns - Administered data array
 */
const evaluateAdministeredMedication = (
  fhirBundle: Bundle,
): AdministeredMedicationTableData[] => {
  const fhirIndex = getFhirIndex(fhirBundle);
  const administeredMedications =
    evaluateAllReferences<MedicationAdministration>(
      fhirBundle,
      fhirIndex,
      fhirPathMappings.adminMedicationsRefs,
    );

  return administeredMedications.map((medicationAdministration) => {
    let medication: Medication | undefined;
    if (medicationAdministration?.medicationReference?.reference) {
      medication = evaluateReference(
        fhirIndex,
        medicationAdministration.medicationReference.reference,
      );
    }

    const therapeuticResponses = evaluateAll(
      medicationAdministration,
      fhirPathMappings.adminMedicationTherapeuticResponseObs,
    ).map((c) => formatCodeableConcept(c) ?? "");
    const therapeuticResponseText =
      therapeuticResponses.length > 0
        ? therapeuticResponses.join("\n")
        : undefined;

    const doseValue =
      medicationAdministration?.dosage?.dose?.value &&
      medicationAdministration?.dosage?.dose?.unit
        ? formatQuantity(medicationAdministration.dosage.dose)
        : undefined;

    return {
      date:
        medicationAdministration?.effectiveDateTime ??
        medicationAdministration?.effectivePeriod?.start,
      name: formatCodeableConcept(medication?.code),
      dose: doseValue,
      route: formatCodeableConcept(medicationAdministration?.dosage?.route),
      therapeuticResponse: therapeuticResponseText,
      text: medicationAdministration?.dosage?.text,
    };
  });
};

/**
 * Generates a formatted table representing the (History of) Medications.
 * @param fhirBundle - The FHIR bundle
 * @returns - A formatted table React element representing the list of Medications, or undefined if the array is empty.
 */
export const returnMedicationsTable = (fhirBundle: Bundle) => {
  const fhirIndex = getFhirIndex(fhirBundle);
  const medicationStatements = evaluateAllReferences<MedicationStatement>(
    fhirBundle,
    fhirIndex,
    fhirPathMappings.medicationStatementRefs,
  );
  if (medicationStatements.length === 0) return;

  sortResourcesByDate(medicationStatements, fhirPathMappings.effectiveX);

  return (
    <ExpandCollapseAccordion
      className="accordion-rr"
      descriptor="medications"
      items={medicationStatements.map((medicationStatement) => {
        const medRef = evaluateOne(
          medicationStatement,
          fhirPathMappings.medicationStatementMedicationRef,
        );
        const medication = evaluateReference(fhirIndex, medRef);
        const medRequestRef = evaluateOne(
          medicationStatement,
          fhirPathMappings.medicationStatementMedicationRequestRef,
        );
        const medicationRequest = evaluateReference(fhirIndex, medRequestRef);
        const medDosage = evaluateOne(
          medicationStatement,
          fhirPathMappings.dosage,
        );

        const medicationName = toSentenceCase(
          evaluateValue(medication, fhirPathMappings.code),
        );
        const medicationStatus = toSentenceCase(
          evaluateValue(medicationStatement, "status"),
        );
        const medDosageTimingVal = evaluateOne(
          medDosage,
          fhirPathMappings.medicationStatementDosageTimingPeriod,
        );
        const medDosageTimingUnit = evaluateValue(
          medDosage,
          "timing.repeat.periodUnit",
        );

        const content = [
          {
            title: "Date/Time",
            value:
              evaluateDisplayValue(
                medicationStatement,
                fhirPathMappings.effectiveX,
              ) || noData,
          },
          {
            title: "Timing",
            value:
              formatQuantity({
                value: medDosageTimingVal,
                unit: medDosageTimingUnit,
              }) || noData,
          },
          {
            title: "Medication Instructions",
            value: evaluateValue(medDosage, "text") || noData,
          },
          {
            title: "Dosage Route",
            value: toSentenceCase(evaluateValue(medDosage, "route")) || noData,
          },
          {
            title: "Dose Quantity",
            value:
              evaluateValue(medDosage, "doseAndRate.doseQuantity") || noData,
          },
          {
            title: "Rate Quantity",
            value:
              evaluateValue(medDosage, "doseAndRate.doseQuantity") || noData,
          },
          {
            title: "Number of refills",
            value:
              evaluateValue(
                medicationRequest,
                "dispenseRequest.numberOfRepeatsAllowed",
              ) || noData,
          },
          {
            title: "Amount of medication to supply per dispense",
            value:
              evaluateValue(medicationRequest, "dispenseRequest.quantity") ||
              noData,
          },
          {
            title: "Text",
            value:
              evaluateAll(medicationStatement, fhirPathMappings.noteText).join(
                "\n",
              ) || noData,
          },
        ];

        const contentDataDisplay = content.map(({ title, value }, i) => (
          <DataDisplay
            key={`wi-${i}`}
            item={{
              title,
              value,
              dividerLine: false,
            }}
          />
        ));

        return {
          title: (
            <div className="display-flex flex-row flex-no-wrap flex-justify">
              <span>{medicationName}</span>
              <span className="font-size-xs text-base">{medicationStatus}</span>
            </div>
          ),
          expanded: false,
          content: contentDataDisplay,
          id: medicationStatement.id || `${Math.random()}`,
          headingLevel: "h5",
        };
      })}
    />
  );
};

/**
 * Generates a formatted table representing the list of procedures based on the provided array of procedures and mappings.
 * @param fhirBundle - The fhir bundle
 * @returns - A formatted table React element representing the list of procedures, or undefined if the procedures array is empty.
 */
export const returnProceduresTable = (
  fhirBundle: Bundle,
): React.JSX.Element | undefined => {
  const fhirIndex = getFhirIndex(fhirBundle);
  // Literal Procedure resources
  const procedures = evaluateAll(fhirBundle, fhirPathMappings.procedures);

  // References to Observations in the procedure history section
  const obs = evaluateAllReferences<Observation>(
    fhirBundle,
    fhirIndex,
    fhirPathMappings.procedureHistoryRefs,
  );

  if (procedures.length === 0 && obs.length === 0) {
    return undefined;
  }

  const columnInfo: ColumnInfoInput[] = [
    { columnName: "Name", infoPath: "code" },
    {
      columnName: "Date/Time Performed",
      infoPath: "procedureDate",
      sortFn: (a: string, b: string) => {
        const aDate = new Date(
          a.replace("Start: ", "").replace("End: ", "").split("\n")[0],
        );
        const bDate = new Date(
          b.replace("Start: ", "").replace("End: ", "").split("\n")[0],
        );
        return bDate.valueOf() - aDate.valueOf();
      },
    },
    { columnName: "Status", infoPath: "status" },
    {
      columnName: "Details",
      hiddenBaseText: "details",
      evaluateEntry: (el) => evaluateProcedureDetails(fhirBundle, el),
    },
  ];

  const procBundle = [...procedures, ...obs];

  return (
    <EvaluateTable
      resources={procBundle}
      columns={columnInfo}
      className="margin-y-0"
    />
  );
};

const evaluateProcedureDetails = (fhirBundle: Bundle, procedure: Element) => {
  const fhirIndex = getFhirIndex(fhirBundle);
  const content = [
    {
      title: "Reason",
      value: evaluateAll(procedure, fhirPathMappings.procedureReason).join(
        "\n",
      ),
    },
    {
      title: "Body Site",
      value: evaluateAll(procedure, fhirPathMappings.procedureBodySite)
        .map((v) => formatCodeableConcept(v))
        .join("\n"),
    },
    {
      title: "Method",
      value: evaluateAll(procedure, fhirPathMappings.procedureMethod)
        .map((v) => formatCodeableConcept(v))
        .join("\n"),
    },
    {
      title: "Outcome",
      value: evaluateDisplayValue(procedure, fhirPathMappings.valueX),
    },
    {
      title: "Complication",
      value: evaluateAll(procedure, fhirPathMappings.procedureComplication)
        .map((v) => formatCodeableConcept(v))
        .join("\n"),
    },
    {
      title: "Priority",
      value: evaluateValue(procedure, fhirPathMappings.procedurePriority),
    },
    {
      title: "Specimen",
      value: evaluateAll(procedure, fhirPathMappings.procedureSpecimen)
        .map((v) => formatCodeableConcept(v))
        .join("\n"),
    },
    {
      title: "Product",
      value: evaluateAll(procedure, fhirPathMappings.procedureProductRef)
        .map((r) => evaluateReference<Device>(fhirIndex, r.reference))
        .filter(notEmpty)
        .map((d) =>
          [
            formatCodeableConcept(d.type),
            d.identifier &&
              `ID: ${d.identifier?.map(({ value }) => value).join(", ")}`,
          ]
            .filter(Boolean)
            .join("\n"),
        )
        .join("\n\n"),
    },
    {
      title: "Medication",
      value: evaluateAll(procedure, fhirPathMappings.procedureMedRef)
        .map((r) =>
          evaluateReference<MedicationAdministration>(fhirIndex, r.reference),
        )
        .filter(notEmpty)
        .map((ma) => {
          const med = evaluateReference<Medication>(
            fhirIndex,
            ma.medicationReference?.reference,
          );
          return formatCodeableConcept(med?.code);
        })
        .filter(Boolean)
        .join("\n"),
    },
    {
      title: "Service Location",
      value: formatAddress(
        evaluateReference<Location>(
          fhirIndex,
          evaluateOne(procedure, fhirPathMappings.procedureLocationRef)
            ?.reference,
        )?.address,
      ),
    },
    {
      title: "Organization",
      value: evaluateAll(procedure, fhirPathMappings.procedureOrgRef)
        .map((r) => evaluateReference<Organization>(fhirIndex, r.reference))
        .filter(notEmpty)
        .map((o) =>
          [o.name, formatAddressList(o.address), formatContactPoint(o.telecom)]
            .filter(Boolean)
            .join("\n"),
        )
        .join("\n\n"),
    },
  ].filter(({ value }) => !!value);

  if (content.length === 0) return;

  return content.map(({ title, value }, i) => (
    <DataDisplay
      key={title}
      item={{ title, value, dividerLine: i < content.length - 1 }}
    />
  ));
};

// =============================================================================
// Clinical Info: Immunizations
// =============================================================================

type ModifiedImmunization = Omit<Immunization, "manufacturer"> & {
  manufacturer?: Reference & {
    name?: string;
  };
};

/**
 * Generates a formatted table representing the list of immunizations based on the provided array of immunizations and mappings.
 * @param fhirBundle - The FHIR bundle containing patient and immunizations information.
 * @param immunizationsArray - An array containing the list of immunizations.
 * @param caption - The string to display above the table
 * @param className - Optional. The css class to be added to the table.
 * @returns - A formatted table React element representing the list of immunizations, or undefined if the immunizations array is empty.
 */
export const returnImmunizations = (
  fhirBundle: Bundle,
  immunizationsArray: Immunization[],
  caption: string,
  className?: string,
): React.JSX.Element | undefined => {
  if (immunizationsArray.length === 0) {
    return undefined;
  }
  const fhirIndex = getFhirIndex(fhirBundle);

  const columnInfo: ColumnInfoInput[] = [
    { columnName: "Name", infoPath: "immunizationsName" },
    {
      columnName: "Effective Date/Time",
      infoPath: "immunizationsAdminDate",
      className: "minw-10",
    },
    { columnName: "Status", infoPath: "status", className: "minw-15" },
    {
      columnName: "Status Reason",
      infoPath: "statusReason",
      className: "minw-15",
    },
    {
      columnName: "Dose Number",
      infoPath: "immunizationsDoseNumber",
      className: "minw-10",
    },
    {
      columnName: "Manufacturer",
      infoPath: "immunizationsManufacturerName",
      className: "minw-18",
    },
    {
      columnName: "Lot Number",
      infoPath: "immunizationsLotNumber",
      className: "minw-15",
    },
  ];

  const modifiedImmunizations: ModifiedImmunization[] = immunizationsArray.map(
    (initialImmunization) => {
      const newImmunization: ModifiedImmunization = {
        ...initialImmunization,
      };

      const manufacturer = evaluateReference<Organization>(
        fhirIndex,
        initialImmunization.manufacturer?.reference,
      );

      if (manufacturer) {
        newImmunization.manufacturer = {
          ...initialImmunization.manufacturer,
          name: manufacturer.name || "",
        };
      }

      return newImmunization;
    },
  );

  sortResourcesByDate(modifiedImmunizations, fhirPathMappings.occurrenceX);

  return (
    <EvaluateTable
      resources={modifiedImmunizations}
      columns={columnInfo}
      caption={caption}
      className={classNames("margin-y-0", className)}
    />
  );
};

// =============================================================================
// Clinical Info: Diagnostics and Vital Signs
// =============================================================================

/**
 * Returns a formatted table displaying vital signs information.
 * @param fhirBundle - The FHIR bundle containing vital signs information.
 * @returns The JSX element representing the table, or undefined if no vital signs are found.
 */
export const returnVitalsTable = (fhirBundle: Bundle) => {
  const vitals = evaluateAll(fhirBundle, fhirPathMappings.patientVitalSigns);

  if (vitals.length === 0) return;

  // Sort by code to get consistent and reasonable order (e.g. blood pressures near each other)
  vitals.sort((a, b) =>
    (a?.code?.coding?.[0]?.code ?? 0) < (b?.code?.coding?.[0]?.code ?? 0)
      ? -1
      : 1,
  );

  const columns = [
    {
      columnName: "Vital Reading",
      infoPath: "code",
      applyToValue: toSentenceCase,
    },
    { columnName: "Result", infoPath: "valueX" },
    {
      columnName: "Date/Time",
      infoPath: "effectiveX",
    },
  ];

  return (
    <EvaluateTable
      resources={vitals}
      columns={columns}
      className="margin-y-0"
      fixed={false}
      outerBorder={false}
    />
  );
};
