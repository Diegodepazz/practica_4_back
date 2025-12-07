export type Project = {
  _id?: string;
  name: string;
  description?: string;
  startDate: Date;
  endDate: Date;
  owner: string;        
  members: string[];    
};