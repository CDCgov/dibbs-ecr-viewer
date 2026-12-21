/**
 * @jest-environment node
 */
import { S3ServiceException } from "@aws-sdk/client-s3";
import { BlobServiceClient } from "@azure/storage-blob";
import { GaxiosError } from "@google-cloud/storage";

import { gcpClient } from "@/app/data/blobStorage/gcpClient";
import { s3Client } from "@/app/data/blobStorage/s3Client";
import {
  AZURE_SOURCE,
  GCP_SOURCE,
  S3_SOURCE,
} from "@/app/data/blobStorage/utils";
import {
  getAzure,
  getFhirData,
  getS3,
} from "@/app/view-data/services/fhirDataService";

jest.mock("@/app/data/blobStorage/s3Client");
jest.mock("@/app/data/blobStorage/gcpClient", () => ({
  gcpClient: jest.fn(),
}));
jest.mock("@azure/storage-blob", () => ({
  BlobServiceClient: {
    fromConnectionString: jest.fn(),
  },
}));

jest.mock("@/app/data/blobStorage/utils", () => {
  const originalModule = jest.requireActual("@/app/data/blobStorage/utils");
  return {
    ...originalModule,
    streamToJson: (body: string) => body,
  };
});
jest.mock("@/app/services/auditLogService", () => ({
  audit: jest.fn().mockImplementation((subject, action, fn) => fn),
}));

const defaultFhirBundle = "hi";
const simpleResponse = {
  fhirBundle: defaultFhirBundle,
};

describe("getFhirData", () => {
  afterEach(() => {
    process.env.SOURCE = S3_SOURCE;
    jest.resetAllMocks();
  });

  it("should return a 500 response when METADATA_DATABASE_TYPE is invalid", async () => {
    (process.env.SOURCE as any) = "p0$+gre$";

    const response = await getFhirData({ eicr_id: "123" });

    jest.spyOn(console, "error").mockImplementation();
    expect(response.status).toEqual(500);
    expect(response.payload).toEqual({
      message: "Invalid source",
    });
  });

  describe("gcp", () => {
    beforeEach(() => {
      process.env.SOURCE = GCP_SOURCE;
      process.env.ECR_BUCKET_NAME = "ecr-viewer-files";
    });
    afterAll(() => {
      process.env.ECR_BUCKET_NAME = "";
    });

    it("should return 200 when the file is found", async () => {
      jest.spyOn(console, "error").mockImplementation(() => {});
      (gcpClient as jest.Mock).mockReturnValue({
        file: () => ({ download: () => "Some text" }),
      });

      const response = await getFhirData({ eicr_id: "1234" });

      expect(response.payload).toEqual({ fhirBundle: "Some text" });
      expect(response.status).toEqual(200);
    });

    it("should return 404 when file not found", async () => {
      jest.spyOn(console, "error").mockImplementation(() => {});
      const config = {
        url: new URL("https://ecr-viewer.test/1234.json"),
        headers: new Headers(),
      };
      const notFoundResponse = Object.assign(
        new Response(null, { status: 404 }),
        {
          config,
          data: null,
        },
      );
      (gcpClient as jest.Mock).mockReturnValue({
        file: () => ({
          download: () =>
            Promise.reject(
              new GaxiosError("Not found", config, notFoundResponse),
            ),
        }),
      });

      const response = await getFhirData({ eicr_id: "1234" });

      expect(response.payload).toEqual({ message: "eCR ID not found" });
      expect(response.status).toEqual(404);
    });

    it("should return 500 when an error is thrown", async () => {
      jest.spyOn(console, "error").mockImplementation(() => {});
      (gcpClient as jest.Mock).mockReturnValue({
        file: () => ({
          download: () => Promise.reject(new Error("Something went wrong!")),
        }),
      });

      const response = await getFhirData({ eicr_id: "1234" });

      expect(response.payload).toEqual({
        message: "Something went wrong!",
      });
      expect(response.status).toEqual(500);
    });

    it("should return 500 when a string is thrown", async () => {
      jest.spyOn(console, "error").mockImplementation(() => {});
      (gcpClient as jest.Mock).mockReturnValue({
        file: () => ({
          download: () => Promise.reject("Uh oh :|"),
        }),
      });

      const response = await getFhirData({ eicr_id: "1234" });

      expect(response.payload).toEqual({
        message: "Internal Server Error.",
      });
      expect(response.status).toEqual(500);
    });

    it("should return 500 ECR_BUCKET_NAME is not set", async () => {
      process.env.ECR_BUCKET_NAME = "";
      jest.spyOn(console, "error").mockImplementation(() => {});

      const response = await getFhirData({ eicr_id: "1234" });

      expect(response.payload).toEqual({
        message: "Failed to download the FHIR data due to misconfiguration.",
      });
      expect(response.status).toEqual(500);
    });
  });
});

describe("getS3", () => {
  afterEach(() => {
    process.env.SOURCE = S3_SOURCE;
    jest.resetAllMocks();
  });

  it("should return ecr when database query succeeds", async () => {
    s3Client.send = jest.fn().mockReturnValue({ Body: defaultFhirBundle });
    const response = await getS3("123");

    expect(response.status).toEqual(200);
    expect(response.payload).toEqual({
      fhirBundle: defaultFhirBundle,
    });
    expect(s3Client.send).toHaveBeenCalledTimes(1);
  });

  it("should be called by getFhirData when source is S3", async () => {
    process.env.SOURCE = S3_SOURCE;
    s3Client.send = jest.fn().mockReturnValue({ Body: defaultFhirBundle });
    const response = await getFhirData({ eicr_id: "123" });

    expect(response.status).toEqual(200);
    expect(response.payload).toEqual(simpleResponse);
    expect(s3Client.send).toHaveBeenCalledTimes(1);
  });

  it("should return a 404 error response when id is unknown", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});

    s3Client.send = jest.fn().mockImplementation(async () => {
      throw new S3ServiceException({
        name: "NoSuchKey",
        message: "No such Key",
        $fault: "server",
        $metadata: {},
      });
    });
    const response = await getS3("123");
    expect(response.status).toEqual(404);
    expect(response.payload).toEqual({ message: "eCR ID not found" });
    expect(s3Client.send).toHaveBeenCalledTimes(1);
  });

  it("should return a 500 error response when an unexpected error occurs", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});

    s3Client.send = jest.fn().mockImplementation(async () => {
      throw new S3ServiceException({
        name: "Something else",
        message: "Oh no!",
        $fault: "server",
        $metadata: {},
      });
    });
    const response = await getS3("123");
    expect(response.status).toEqual(500);
    expect(response.payload).toEqual({ message: "Oh no!" });
    expect(s3Client.send).toHaveBeenCalledTimes(1);
  });

  it("should return a 500 error response when error is not an S3ServiceException", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});

    s3Client.send = jest.fn().mockImplementation(async () => {
      throw new Error("test error");
    });
    const response = await getS3("123");
    expect(response.status).toEqual(500);
    expect(response.payload).toEqual({ message: "test error" });
    expect(s3Client.send).toHaveBeenCalledTimes(1);
  });
});

describe("getAzure", () => {
  const blockBlobClient = {
    download: jest.fn(),
  };

  beforeEach(() => {
    process.env.AZURE_STORAGE_CONNECTION_STRING = "connection";
    const containerClient = {
      getBlobClient: jest.fn().mockReturnValue(blockBlobClient),
    };

    const blobClient = {
      getContainerClient: jest.fn().mockReturnValue(containerClient),
    };

    (BlobServiceClient.fromConnectionString as jest.Mock).mockReturnValue(
      blobClient,
    );
  });

  afterEach(() => {
    process.env.SOURCE = S3_SOURCE;
    delete process.env.AZURE_STORAGE_CONNECTION_STRING;
    jest.resetAllMocks();
  });

  it("should return ecr when database query succeeds", async () => {
    blockBlobClient.download = jest
      .fn()
      .mockReturnValue({ readableStreamBody: defaultFhirBundle });
    const response = await getAzure("123");

    expect(response.status).toEqual(200);
    expect(response.payload).toEqual({
      fhirBundle: defaultFhirBundle,
    });
    expect(blockBlobClient.download).toHaveBeenCalledTimes(1);
  });

  it("should be called by getFhirData when source is azure", async () => {
    process.env.SOURCE = AZURE_SOURCE;
    blockBlobClient.download = jest
      .fn()
      .mockReturnValue({ readableStreamBody: defaultFhirBundle });
    const response = await getFhirData({ eicr_id: "123" });

    expect(response.status).toEqual(200);
    expect(response.payload).toEqual(simpleResponse);
    expect(blockBlobClient.download).toHaveBeenCalledTimes(1);
  });

  it("should return a 404 error response when id unknown", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});

    blockBlobClient.download = jest.fn().mockImplementation(async () => {
      throw { statusCode: 404, code: "ResourceNotFound" };
    });
    const response = await getAzure("123");
    expect(response.status).toEqual(404);
    expect(response.payload).toEqual({ message: "eCR ID not found" });
    expect(blockBlobClient.download).toHaveBeenCalledTimes(1);
  });

  it("should return a 500 error response when database query fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});

    blockBlobClient.download = jest.fn().mockImplementation(async () => {
      throw { statusCode: 409, message: "Oh no!" };
    });
    const response = await getAzure("123");
    expect(response.status).toEqual(500);
    expect(response.payload).toEqual({ message: "Oh no!" });
    expect(blockBlobClient.download).toHaveBeenCalledTimes(1);
  });

  it("should return a 500 error response when azure is not setup", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});

    blockBlobClient.download = jest.fn().mockImplementation(async () => {
      throw { statusCode: 409, message: "Oh no!" };
    });
    const response = await getAzure("123");
    expect(response.status).toEqual(500);
    expect(response.payload).toEqual({ message: "Oh no!" });
    expect(blockBlobClient.download).toHaveBeenCalledTimes(1);
  });
  it("should return a 500 error response when AZURE_STORAGE_CONNECTION_STRING is missing", async () => {
    delete process.env.AZURE_STORAGE_CONNECTION_STRING;
    blockBlobClient.download = jest.fn().mockImplementation(async () => {
      throw { statusCode: 409, message: "Oh no!" };
    });
    const response = await getAzure("123");
    expect(response.status).toEqual(500);
    expect(response.payload).toEqual({
      message:
        "Failed to download the FHIR data due to misconfiguration of client.",
    });
  });
});
