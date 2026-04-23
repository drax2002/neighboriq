import {
  GetObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';

const s3Client = new S3Client({
  region: process.env.AWS_REGION,
});

export const bulkReadS3Csv = async (bucketName: string) => {
  try {
    const listCommand = new ListObjectsV2Command({
      Bucket: bucketName,
    });

    const listResponse = await s3Client.send(listCommand);

    if (!listResponse.Contents) return [];

    const csvResults = await Promise.all(
      listResponse.Contents.filter((obj) => obj.Key?.endsWith('.csv')).map(
        async (obj) => {
          const getCommand = new GetObjectCommand({
            Bucket: bucketName,
            Key: obj.Key,
          });

          const getResponse = await s3Client.send(getCommand);

          const csvData = await getResponse.Body?.transformToString();

          return {
            key: obj.Key,
            data: csvData,
          };
        },
      ),
    );

    return csvResults;
  } catch (err) {
    console.error('Error reading S3 CSV files:', err);
    throw err;
  }
};
