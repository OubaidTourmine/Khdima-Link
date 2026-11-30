import type { Job } from '../../types/job'
import { useState, type FormEvent } from 'react';


interface ApplicationPreviewData {
    jobId: number;
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    cv: File;
}

interface ApplicationFormProps {
    job: Job;
    onSubmit: (data: ApplicationPreviewData) => void;
    onCancel: () => void;
}


export default function ApplicationForm({
  job,
  onCancel,
  onSubmit
}: ApplicationFormProps) {
    const [firstName, setFirstName] = useState('')
    const [lastName, setLastName] = useState('')
    const [email, setEmail] = useState('')
    const [phone, setPhone] = useState('')
    const [cv, setCv] = useState<File | null>(null);

    function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
  
    if (!cv) return;
  
    onSubmit({
      jobId: job.id,
      firstName,
      lastName,
      email,
      phone,
      cv,
    });
  }
  return (
    <form onSubmit={handleSubmit}>
      <h2>Apply for {job.title}</h2>
      <p>{job.company}</p>

      <div>
        <label htmlFor="firstName">First name</label>
        <input
          type="text"
          id="firstName"
          name="firstName"
          placeholder="Enter your first name"
          value={firstName}
          onChange={(event) => setFirstName(event.target.value)}
          required
        />
        <label htmlFor="lastName">Last name</label>
        <input
          type="text"
          id="lastName"
          name="lastName"
          placeholder="Enter your last name"
          value={lastName}
          onChange={(event) => setLastName(event.target.value)}
          required
        />
        <label htmlFor="email">Email</label>
        <input
          type="email"
          id="email"
          name="email"
          placeholder="Enter your email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <label htmlFor="phone">Phone Number</label>
        <input
          type="tel"
          id="phone"
          name="phone"
          placeholder="Enter your phone number"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          required
        />
        <label htmlFor="cv">CV</label>
        <input
          type="file"
          id="cv"
          name="cv"
          accept=".pdf,.doc,.docx"
          onChange={(event) => setCv(event.target.files?.[0] ?? null)}
          required
          />
      </div>
      <button type="submit">Submit</button>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
    </form>
  );

  
}
