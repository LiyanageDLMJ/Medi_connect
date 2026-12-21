import { createClient } from "@supabase/supabase-js";
import { getConfig } from "../Config/env";

// The secret key stays on the server. The browser never talks to
// Supabase directly, so the cvdata bucket can be private.
const { url, secretKey } = getConfig().supabase;

export const supabase = createClient(url, secretKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Helper function to extract file path from Supabase URL
export const extractFilePathFromUrl = (url: string): string | null => {
  try {
    const urlObj = new URL(url);
    const pathParts = urlObj.pathname.split('/');
    const bucketIndex = pathParts.findIndex(part => part === 'cvdata');
    
    if (bucketIndex !== -1 && bucketIndex < pathParts.length - 1) {
      return pathParts.slice(bucketIndex + 1).join('/');
    }
    return null;
  } catch (error) {
    console.error("Error parsing Supabase URL:", error instanceof Error ? error.name : 'unknown error');
    return null;
  }
};

// Helper function to delete file from Supabase storage
export const deleteFileFromSupabase = async (filePath: string): Promise<boolean> => {
  try {
    const { error } = await supabase.storage
      .from('cvdata')
      .remove([filePath]);
    
    if (error) {
      console.error("Error deleting file from Supabase:", error instanceof Error ? error.name : 'unknown error');
      return false;
    }
    
    return true;
  } catch (error) {
    console.error("Error in deleteFileFromSupabase:", error instanceof Error ? error.name : 'unknown error');
    return false;
  }
};

// Helper function to check if file exists in Supabase storage
export const checkFileExists = async (filePath: string): Promise<boolean> => {
  try {
    const { data, error } = await supabase.storage
      .from('cvdata')
      .list(filePath.split('/').slice(0, -1).join('/'), {
        search: filePath.split('/').pop()
      });
    
    if (error) {
      console.error("Error checking file existence:", error instanceof Error ? error.name : 'unknown error');
      return false;
    }
    
    return data && data.length > 0;
  } catch (error) {
    console.error("Error in checkFileExists:", error instanceof Error ? error.name : 'unknown error');
    return false;
  }
};
